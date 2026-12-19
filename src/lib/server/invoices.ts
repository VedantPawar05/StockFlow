import { PoolClient } from 'pg';
import { HttpError } from '@/lib/server/auth';
import { getTodayIso } from '@/lib/server/accounting';
import { calculateLineTaxes, isInterstate, round2 } from '@/lib/gst';
import { Company, CompanySettings, Invoice, Item, Party } from '@/types/database';

export interface SaveInvoiceInput {
  id?: string;
  party_id: string;
  invoice_number?: string;
  invoice_date: string;
  due_date?: string | null;
  payment_terms?: string;
  status: 'draft' | 'unpaid';
  notes?: string | null;
  terms?: string | null;
  items: Array<{
    item_id: string;
    quantity: number;
    rate: number;
    discount_pct: number;
    gst_rate: number;
  }>;
}

export async function saveInvoiceTransaction(
  client: PoolClient,
  companyId: string,
  userId: string,
  payload: SaveInvoiceInput
): Promise<string> {
  if (!['draft', 'unpaid'].includes(payload.status)) {
    throw new HttpError(400, `Invalid initial invoice status: ${payload.status}`);
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new HttpError(400, 'Invoice must contain at least one line item.');
  }

  const compRes = await client.query<Company>(`SELECT * FROM public.companies WHERE id = $1 LIMIT 1`, [
    companyId,
  ]);
  const company = compRes.rows[0];
  if (!company) throw new HttpError(404, 'Company workspace not found.');

  const setRes = await client.query<CompanySettings>(
    `SELECT * FROM public.company_settings WHERE company_id = $1 FOR UPDATE`,
    [companyId]
  );
  const settings = setRes.rows[0];
  if (!settings) throw new HttpError(404, 'Company settings not found.');

  const partyRes = await client.query<Party>(
    `SELECT * FROM public.parties WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [payload.party_id, companyId]
  );
  const party = partyRes.rows[0];
  if (!party) throw new HttpError(404, 'Customer party not found.');
  if (!['customer', 'both'].includes(party.type)) {
    throw new HttpError(400, `Selected party "${party.name}" is not a customer.`);
  }

  const autoDetectGst = settings.auto_detect_gst ?? true;
  const interstate = autoDetectGst ? isInterstate(company.state, party.state) : false;
  const taxExclusive = settings.tax_exclusive ?? true;
  const roundOffEnabled = settings.round_off_total ?? true;
  const invoiceDate = payload.invoice_date || getTodayIso();
  const dueDate = payload.due_date || null;
  const today = getTodayIso();

  const targetStatus =
    payload.status === 'draft'
      ? 'draft'
      : dueDate && dueDate < today
      ? 'overdue'
      : 'unpaid';

  let invId: string;
  let invNumber: string;
  const existingDraftItemIds = new Set<string>();

  if (payload.id) {
    const existingRes = await client.query<Invoice>(
      `SELECT * FROM public.invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`,
      [payload.id, companyId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new HttpError(404, 'Invoice not found.');
    if (existing.status !== 'draft' || existing.stock_deducted) {
      throw new HttpError(400, 'Only draft invoices can be edited.');
    }
    invId = existing.id;
    invNumber = payload.invoice_number?.trim() || existing.invoice_number;
    const prevLinesRes = await client.query<{ item_id: string }>(
      `SELECT item_id FROM public.invoice_items WHERE invoice_id = $1`,
      [invId]
    );
    prevLinesRes.rows.forEach((r) => existingDraftItemIds.add(r.item_id));
    await client.query(`DELETE FROM public.invoice_items WHERE invoice_id = $1`, [invId]);
  } else {
    const prefix = settings.invoice_prefix || 'INV-2627-';
    const nextNo = Number(settings.next_invoice_number ?? 1);
    const expectedAutoNo = `${prefix}${String(nextNo).padStart(4, '0')}`;
    const requestedNo = payload.invoice_number?.trim();

    if (requestedNo) {
      invNumber = requestedNo;
      if (invNumber === expectedAutoNo) {
        await client.query(
          `UPDATE public.company_settings SET next_invoice_number = next_invoice_number + 1 WHERE id = $1`,
          [settings.id]
        );
      }
    } else {
      invNumber = expectedAutoNo;
      await client.query(
        `UPDATE public.company_settings SET next_invoice_number = next_invoice_number + 1 WHERE id = $1`,
        [settings.id]
      );
    }

    const insInv = await client.query<{ id: string }>(
      `INSERT INTO public.invoices (
          company_id, invoice_number, party_id, invoice_date, due_date, payment_terms,
          place_of_supply, is_interstate, status, stock_deducted, notes, terms, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, false, $10, $11, $12)
       RETURNING id`,
      [
        companyId,
        invNumber,
        party.id,
        invoiceDate,
        dueDate,
        payload.payment_terms || 'Net 30 Days',
        party.state,
        interstate,
        targetStatus,
        payload.notes || null,
        payload.terms || null,
        userId,
      ]
    );
    invId = insInv.rows[0].id;
  }

  // Lock distinct items in deterministic ascending UUID order before stock movements to prevent deadlocks
  const uniqueItemIds = Array.from(new Set(payload.items.map((l) => l.item_id))).sort();
  const lockedItemsRes = await client.query<Item>(
    targetStatus !== 'draft'
      ? `SELECT * FROM public.items WHERE company_id = $1 AND id = ANY($2::uuid[]) ORDER BY id ASC FOR UPDATE`
      : `SELECT * FROM public.items WHERE company_id = $1 AND id = ANY($2::uuid[]) ORDER BY id ASC`,
    [companyId, uniqueItemIds]
  );
  const lockedItemsMap = new Map<string, Item>(lockedItemsRes.rows.map((it) => [it.id, it]));

  let subtotal = 0;
  let discountTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  for (const line of payload.items) {
    const item = lockedItemsMap.get(line.item_id);
    if (!item) throw new HttpError(404, `Line item ${line.item_id} not found.`);
    if (item.is_active === false && (!payload.id || !existingDraftItemIds.has(item.id))) {
      throw new HttpError(400, `Item "${item.name}" is inactive and cannot be added to an invoice.`);
    }

    const qty = Number(line.quantity ?? 0);
    const rate = Number(line.rate ?? item.selling_price);
    const discPct = Number(line.discount_pct ?? 0);
    const gstRate = Number(line.gst_rate ?? item.gst_rate ?? 18);

    if (!Number.isFinite(qty) || qty <= 0) {
      throw new HttpError(400, `Quantity for ${item.name} must be greater than zero.`);
    }
    if (!Number.isFinite(rate) || rate < 0) {
      throw new HttpError(400, `Rate for ${item.name} cannot be negative.`);
    }
    if (!Number.isFinite(discPct) || discPct < 0 || discPct > 100) {
      throw new HttpError(400, `Discount percentage for ${item.name} must be between 0 and 100.`);
    }
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) {
      throw new HttpError(400, `GST rate for ${item.name} must be between 0 and 100.`);
    }

    const calc = calculateLineTaxes(qty, rate, gstRate, interstate, discPct, taxExclusive);

    await client.query(
      `INSERT INTO public.invoice_items (
          company_id, invoice_id, item_id, item_name, hsn_code, unit,
          quantity, rate, discount_pct, discount_amount, gst_rate,
          taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        companyId,
        invId,
        item.id,
        item.name,
        item.hsn_code || null,
        item.unit_of_measure,
        qty,
        rate,
        discPct,
        calc.discountAmount,
        gstRate,
        calc.taxableAmount,
        calc.cgstAmount,
        calc.sgstAmount,
        calc.igstAmount,
        calc.totalAmount,
      ]
    );

    subtotal = round2(subtotal + calc.taxableAmount);
    discountTotal = round2(discountTotal + calc.discountAmount);
    cgstTotal = round2(cgstTotal + calc.cgstAmount);
    sgstTotal = round2(sgstTotal + calc.sgstAmount);
    igstTotal = round2(igstTotal + calc.igstAmount);

    if (targetStatus !== 'draft') {
      await client.query(
        `INSERT INTO public.stock_movements (
            company_id, item_id, party_id, type, quantity,
            reference_type, reference_id, reference_no, note, created_by
         )
         VALUES ($1, $2, $3, 'out', $4, 'invoice', $5, $6, $7, $8)`,
        [
          companyId,
          item.id,
          party.id,
          qty,
          invId,
          invNumber,
          `Dispatched on Invoice ${invNumber}`,
          userId,
        ]
      );
    }
  }

  const totalTax = round2(cgstTotal + sgstTotal + igstTotal);
  const rawTotal = round2(subtotal + totalTax);
  const grandTotal = roundOffEnabled ? Math.round(rawTotal) : rawTotal;
  const roundOff = round2(grandTotal - rawTotal);

  await client.query(
    `UPDATE public.invoices
     SET invoice_number = $1,
         party_id = $2,
         invoice_date = $3,
         due_date = $4,
         payment_terms = $5,
         place_of_supply = $6,
         is_interstate = $7,
         subtotal = $8,
         discount_total = $9,
         cgst_amount = $10,
         sgst_amount = $11,
         igst_amount = $12,
         total_tax = $13,
         round_off = $14,
         grand_total = $15,
         status = $16,
         stock_deducted = $17,
         notes = $18,
         terms = $19
     WHERE id = $20 AND company_id = $21`,
    [
      invNumber,
      party.id,
      invoiceDate,
      dueDate,
      payload.payment_terms || 'Net 30 Days',
      party.state,
      interstate,
      subtotal,
      discountTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      totalTax,
      roundOff,
      grandTotal,
      targetStatus,
      targetStatus !== 'draft',
      payload.notes || null,
      payload.terms || null,
      invId,
      companyId,
    ]
  );

  return invId;
}
