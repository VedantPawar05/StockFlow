import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, requireAuth } from '@/lib/server/auth';
import {
  computePartyBalances,
  computeStockValuationSummary,
  formatLocalDate,
  getItemUnitValuationCost,
  normalizeInvoiceStatus,
} from '@/lib/server/accounting';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';
import { round2 } from '@/lib/gst';
import { buildGstr1Report } from '@/lib/gstr1';
import { Company, Invoice, Item, Party, Payment, StockMovement } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const rl = await checkRateLimit(`reports-read:${session.companyId}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }

    const url = new URL(request.url);
    const dateFrom = url.searchParams.get('from') || undefined;
    const dateTo = url.searchParams.get('to') || undefined;

    const [companyRes, itemsRes, partiesRes, invoicesRes, movementsRes, paymentsRes] =
      await Promise.all([
        query<Pick<Company, 'id' | 'gstin' | 'state'>>(
          `SELECT id, gstin, state FROM public.companies WHERE id = $1 LIMIT 1`,
          [session.companyId]
        ),
        query<Item>(`SELECT * FROM public.items WHERE company_id = $1 ORDER BY created_at DESC`, [
          session.companyId,
        ]),
      query<Party>(`SELECT * FROM public.parties WHERE company_id = $1 ORDER BY name ASC`, [
        session.companyId,
      ]),
      query<Invoice>(
        `SELECT inv.*,
                row_to_json(p.*) AS party,
                COALESCE(
                  (SELECT json_agg(ii.* ORDER BY ii.created_at ASC)
                   FROM public.invoice_items ii
                   WHERE ii.invoice_id = inv.id),
                  '[]'::json
                ) AS items
         FROM public.invoices inv
         LEFT JOIN public.parties p ON p.id = inv.party_id
         WHERE inv.company_id = $1
         ORDER BY inv.created_at DESC`,
        [session.companyId]
      ),
      query<StockMovement>(
        `SELECT sm.*, row_to_json(i.*) AS item, row_to_json(p.*) AS party
         FROM public.stock_movements sm
         LEFT JOIN public.items i ON i.id = sm.item_id
         LEFT JOIN public.parties p ON p.id = sm.party_id
         WHERE sm.company_id = $1
         ORDER BY sm.created_at DESC`,
        [session.companyId]
      ),
      query<Payment>(
        `SELECT pay.*, row_to_json(p.*) AS party, row_to_json(inv.*) AS invoice
         FROM public.payments pay
         LEFT JOIN public.parties p ON p.id = pay.party_id
         LEFT JOIN public.invoices inv ON inv.id = pay.invoice_id
         WHERE pay.company_id = $1
         ORDER BY pay.payment_date DESC, pay.created_at DESC`,
        [session.companyId]
      ),
    ]);

    const allItems = itemsRes.rows;
    const {
      activeItems: items,
      totalStockValue: totalStockValuation,
      lowStockItems,
      outOfStockItems,
    } = computeStockValuationSummary(allItems);
    const invoices = invoicesRes.rows.map(normalizeInvoiceStatus);
    const movements = movementsRes.rows;
    const payments = paymentsRes.rows;
    const partiesWithBalances = computePartyBalances(
      partiesRes.rows,
      invoices,
      payments,
      movements
    );

    const inRange = (d?: string | Date | null) => {
      if (!d) return true;
      const day =
        d instanceof Date
          ? formatLocalDate(d)
          : d.includes('T')
          ? formatLocalDate(new Date(d))
          : d.slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return true;
    };

    const invoicesInRange = invoices.filter((i) => inRange(i.invoice_date));
    const filteredInvoices = invoicesInRange.filter(
      (i) => i.status !== 'draft' && i.status !== 'cancelled'
    );
    const gstr1 = buildGstr1Report(companyRes.rows[0] || null, invoicesInRange, dateFrom, dateTo);
    const filteredMovements = movements.filter((m) => inRange(m.created_at));
    const filteredPayments = payments.filter(
      (p) => p.status !== 'reversed' && inRange(p.payment_date)
    );

    const totalSales = round2(filteredInvoices.reduce((s, i) => s + i.grand_total, 0));

    const purchaseMovements = filteredMovements.filter(
      (m) => m.type === 'in' && m.reference_type === 'purchase_receipt'
    );
    const itemById = new Map(allItems.map((i) => [i.id, i]));
    const totalPurchases = round2(
      purchaseMovements.reduce((s, m) => {
        const unitCost = m.unit_cost ?? itemById.get(m.item_id)?.cost_price ?? 0;
        return s + m.quantity * unitCost;
      }, 0)
    );

    let totalTaxableSales = 0;
    let totalCogs = 0;
    const itemSalesMap = new Map<
      string,
      { itemId: string; name: string; unit: string; qty: number; revenue: number }
    >();
    const customerSalesMap = new Map<
      string,
      { partyId: string; name: string; invoices: number; revenue: number }
    >();
    const gstSlabMap = new Map<
      number,
      { gstRate: number; taxable: number; cgst: number; sgst: number; igst: number; totalTax: number }
    >();

    let cgstSum = 0;
    let sgstSum = 0;
    let igstSum = 0;

    filteredInvoices.forEach((inv) => {
      totalTaxableSales += inv.subtotal;
      cgstSum += inv.cgst_amount;
      sgstSum += inv.sgst_amount;
      igstSum += inv.igst_amount;

      const custEntry = customerSalesMap.get(inv.party_id) || {
        partyId: inv.party_id,
        name: inv.party?.name || 'Customer',
        invoices: 0,
        revenue: 0,
      };
      custEntry.invoices += 1;
      custEntry.revenue = round2(custEntry.revenue + inv.grand_total);
      customerSalesMap.set(inv.party_id, custEntry);

      (inv.items || []).forEach((li) => {
        const master = itemById.get(li.item_id);
        totalCogs += li.quantity * (master?.cost_price || 0);

        const prevItem = itemSalesMap.get(li.item_id) || {
          itemId: li.item_id,
          name: li.item_name,
          unit: li.unit,
          qty: 0,
          revenue: 0,
        };
        prevItem.qty = round2(prevItem.qty + li.quantity);
        prevItem.revenue = round2(prevItem.revenue + li.taxable_amount);
        itemSalesMap.set(li.item_id, prevItem);

        const slab = gstSlabMap.get(li.gst_rate) || {
          gstRate: li.gst_rate,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
        };
        slab.taxable = round2(slab.taxable + li.taxable_amount);
        slab.cgst = round2(slab.cgst + li.cgst_amount);
        slab.sgst = round2(slab.sgst + li.sgst_amount);
        slab.igst = round2(slab.igst + li.igst_amount);
        slab.totalTax = round2(slab.totalTax + li.cgst_amount + li.sgst_amount + li.igst_amount);
        gstSlabMap.set(li.gst_rate, slab);
      });
    });

    const grossProfit = round2(totalTaxableSales - totalCogs);
    const grossMarginPct =
      totalTaxableSales > 0 ? round2((grossProfit / totalTaxableSales) * 100) : 0;

    const monthMap = new Map<
      string,
      { monthKey: string; label: string; invoices: number; sales: number }
    >();
    filteredInvoices.forEach((inv) => {
      const monthKey = inv.invoice_date.slice(0, 7);
      const d = new Date(`${inv.invoice_date}T00:00:00`);
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      const prev = monthMap.get(monthKey) || { monthKey, label, invoices: 0, sales: 0 };
      prev.invoices += 1;
      prev.sales = round2(prev.sales + inv.grand_total);
      monthMap.set(monthKey, prev);
    });

    const sortedMonths = Array.from(monthMap.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey)
    );
    const monthlySales = sortedMonths.map((m, idx) => {
      const prev = idx > 0 ? sortedMonths[idx - 1].sales : 0;
      const growthPct = idx > 0 && prev > 0 ? round2(((m.sales - prev) / prev) * 100) : null;
      return { ...m, growthPct };
    });

    const customerOutstandings = partiesWithBalances.filter(
      (p) => p.balance_direction === 'receivable'
    );
    const supplierOutstandings = partiesWithBalances.filter(
      (p) => p.balance_direction === 'payable'
    );

    const outstandingReceivables = round2(
      customerOutstandings.reduce((s, p) => s + (p.outstanding_balance || 0), 0)
    );
    const outstandingPayables = round2(
      supplierOutstandings.reduce((s, p) => s + (p.outstanding_balance || 0), 0)
    );

    const paymentsReceived = round2(
      filteredPayments
        .filter((p) => p.payment_type === 'received' && p.status === 'completed')
        .reduce((s, p) => s + p.amount, 0)
    );
    const paymentsMade = round2(
      filteredPayments
        .filter((p) => p.payment_type === 'paid' && p.status === 'completed')
        .reduce((s, p) => s + p.amount, 0)
    );

    const lowStockCount = lowStockItems.length;
    const outOfStockCount = outOfStockItems.length;
    const stockInCount = round2(
      filteredMovements.filter((m) => m.type === 'in').reduce((s, m) => s + m.quantity, 0)
    );
    const stockOutCount = round2(
      filteredMovements.filter((m) => m.type === 'out').reduce((s, m) => s + m.quantity, 0)
    );

    const itemVelocities = items.map((it) => {
      const soldQty = itemSalesMap.get(it.id)?.qty || 0;
      const denom = it.current_stock_qty > 0 ? it.current_stock_qty : 1;
      const turnover = round2(soldQty / denom);
      const velocity: 'Fast-Moving' | 'Moderate' | 'Slow-Moving' =
        turnover >= 1.5 ? 'Fast-Moving' : turnover >= 0.5 ? 'Moderate' : 'Slow-Moving';
      return {
        itemId: it.id,
        name: it.name,
        sku: it.sku,
        category: it.category,
        soldQty,
        stockQty: it.current_stock_qty,
        turnover,
        valuation: round2(Number(it.current_stock_qty || 0) * getItemUnitValuationCost(it)),
        velocity,
      };
    });

    return NextResponse.json({
      totalSales,
      totalPurchases,
      grossProfit,
      grossMarginPct,
      outstandingReceivables,
      outstandingPayables,
      paymentsReceived,
      paymentsMade,
      invoiceCount: filteredInvoices.length,
      totalStockValuation,
      lowStockCount,
      outOfStockCount,
      stockInCount,
      stockOutCount,
      monthlySales,
      topItems: Array.from(itemSalesMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 10),
      topCustomers: Array.from(customerSalesMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 10),
      itemVelocities: itemVelocities.sort((a, b) => b.turnover - a.turnover),
      gstTotals: {
        taxableSales: round2(totalTaxableSales),
        cgst: round2(cgstSum),
        sgst: round2(sgstSum),
        igst: round2(igstSum),
        totalTax: round2(cgstSum + sgstSum + igstSum),
      },
      gstBySlab: Array.from(gstSlabMap.values()).sort((a, b) => b.gstRate - a.gstRate),
      gstr1,
      customerOutstandings,
      supplierOutstandings,
      filteredInvoices,
      filteredMovements,
      filteredPayments,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
