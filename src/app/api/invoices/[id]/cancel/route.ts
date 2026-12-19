import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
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
    const body = await request.json().catch(() => ({}));
    const reason = String(body.reason || 'Cancelled by user').trim() || 'Cancelled by user';

    await withTransaction(async (client) => {
      const invRes = await client.query<Invoice>(
        `SELECT * FROM public.invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [params.id, session.companyId]
      );
      const inv = invRes.rows[0];
      if (!inv) throw new HttpError(404, 'Invoice not found.');
      if (inv.status === 'cancelled') {
        throw new HttpError(400, 'Invoice is already cancelled.');
      }

      const payRes = await client.query<{ total: number }>(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM public.payments
         WHERE invoice_id = $1 AND status = 'completed'`,
        [inv.id]
      );
      const activePaid = Number(payRes.rows[0]?.total || 0);
      if (activePaid > 0) {
        throw new HttpError(
          400,
          `Cannot cancel invoice with completed payments (₹${activePaid}). Reverse payments first.`
        );
      }

      if (inv.stock_deducted) {
        const itemsRes = await client.query<InvoiceLineItem>(
          `SELECT * FROM public.invoice_items WHERE invoice_id = $1`,
          [inv.id]
        );
        for (const li of itemsRes.rows) {
          await client.query(
            `INSERT INTO public.stock_movements (
                company_id, item_id, party_id, type, quantity,
                reference_type, reference_id, reference_no, note, created_by
             )
             VALUES ($1, $2, $3, 'in', $4, 'invoice_cancellation', $5, $6, $7, $8)`,
            [
              session.companyId,
              li.item_id,
              inv.party_id,
              li.quantity,
              inv.id,
              inv.invoice_number,
              `Stock restored on cancellation of ${inv.invoice_number}`,
              session.userId,
            ]
          );
        }
      }

      await client.query(
        `UPDATE public.invoices
         SET status = 'cancelled',
             stock_deducted = false,
             cancelled_at = now(),
             cancel_reason = $1
         WHERE id = $2`,
        [reason, inv.id]
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
