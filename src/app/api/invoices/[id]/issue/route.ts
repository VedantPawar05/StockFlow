import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { getTodayIso } from '@/lib/server/accounting';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';
import { Invoice, InvoiceLineItem } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'accountant'],
    });
    const rl = await checkRateLimit(`invoices-write:${session.companyId}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }

    await withTransaction(async (client) => {
      const invRes = await client.query<Invoice>(
        `SELECT * FROM public.invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [params.id, session.companyId]
      );
      const inv = invRes.rows[0];
      if (!inv) throw new HttpError(404, 'Invoice not found.');
      if (inv.status !== 'draft' || inv.stock_deducted) {
        throw new HttpError(400, 'Invoice is already issued or stock was already deducted.');
      }

      const itemsRes = await client.query<InvoiceLineItem>(
        `SELECT * FROM public.invoice_items WHERE invoice_id = $1`,
        [inv.id]
      );
      if (itemsRes.rows.length === 0) {
        throw new HttpError(400, 'Cannot issue a draft invoice with zero line items.');
      }

      for (const li of itemsRes.rows) {
        await client.query(
          `INSERT INTO public.stock_movements (
              company_id, item_id, party_id, type, quantity,
              reference_type, reference_id, reference_no, note, created_by
           )
           VALUES ($1, $2, $3, 'out', $4, 'invoice', $5, $6, $7, $8)`,
          [
            session.companyId,
            li.item_id,
            inv.party_id,
            li.quantity,
            inv.id,
            inv.invoice_number,
            `Dispatched on Invoice ${inv.invoice_number}`,
            session.userId,
          ]
        );
      }

      const today = getTodayIso();
      const nextStatus = inv.due_date && inv.due_date < today ? 'overdue' : 'unpaid';

      await client.query(
        `UPDATE public.invoices
         SET status = $1, stock_deducted = true
         WHERE id = $2`,
        [nextStatus, inv.id]
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
