import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';
import { round2 } from '@/lib/gst';
import { Invoice, Payment } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'accountant'],
    });
    const rl = await checkRateLimit(`payments-write:${session.companyId}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = await request.json().catch(() => ({}));

    const payment = await withTransaction(async (client) => {
      const payRes = await client.query<Payment>(
        `SELECT * FROM public.payments WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [params.id, session.companyId]
      );
      const pay = payRes.rows[0];
      if (!pay) throw new HttpError(404, 'Payment not found.');
      if (pay.status === 'reversed') {
        throw new HttpError(400, 'Reversed payments cannot be edited.');
      }

      const nextStatus = String(body.status || pay.status);
      const nextMode = String(body.payment_mode || pay.payment_mode);
      const nextDate = body.payment_date ? String(body.payment_date) : pay.payment_date;
      const nextRef =
        body.reference_no !== undefined
          ? body.reference_no
            ? String(body.reference_no).trim()
            : null
          : pay.reference_no;
      const nextNotes =
        body.notes !== undefined ? (body.notes ? String(body.notes).trim() : null) : pay.notes;

      if (!['completed', 'pending', 'failed'].includes(nextStatus)) {
        throw new HttpError(400, 'Invalid payment status.');
      }
      if (!['cash', 'bank_transfer', 'upi', 'cheque'].includes(nextMode)) {
        throw new HttpError(400, 'Invalid payment mode.');
      }

      if (nextRef && nextStatus !== 'failed') {
        const dupRes = await client.query(
          `SELECT id FROM public.payments
           WHERE company_id = $1
             AND party_id = $2
             AND id <> $3
             AND LOWER(TRIM(reference_no)) = LOWER($4)
             AND status NOT IN ('reversed', 'failed')
           LIMIT 1`,
          [session.companyId, pay.party_id, pay.id, nextRef]
        );
        if (dupRes.rowCount && dupRes.rowCount > 0) {
          throw new HttpError(
            409,
            `Duplicate transaction reference "${nextRef}" already recorded for this party.`
          );
        }
      }

      if (pay.invoice_id && pay.payment_type === 'received' && nextStatus === 'completed') {
        const invRes = await client.query<Invoice>(
          `SELECT * FROM public.invoices WHERE id = $1 AND company_id = $2 FOR UPDATE`,
          [pay.invoice_id, session.companyId]
        );
        const inv = invRes.rows[0];
        if (!inv) throw new HttpError(404, 'Linked invoice not found.');
        if (['draft', 'cancelled'].includes(inv.status)) {
          throw new HttpError(400, `Cannot complete payment for a ${inv.status} invoice.`);
        }

        const otherPaidRes = await client.query<{ total: number }>(
          `SELECT COALESCE(SUM(amount), 0) AS total
           FROM public.payments
           WHERE invoice_id = $1
             AND id <> $2
             AND payment_type = 'received'
             AND status = 'completed'`,
          [pay.invoice_id, pay.id]
        );
        const otherPaid = Number(otherPaidRes.rows[0]?.total || 0);
        if (round2(otherPaid + Number(pay.amount)) > Number(inv.grand_total)) {
          throw new HttpError(
            400,
            `Completing this payment (₹${pay.amount}) would exceed invoice total (₹${inv.grand_total}).`
          );
        }
      }

      const upd = await client.query<Payment>(
        `UPDATE public.payments
         SET payment_date = $1, payment_mode = $2, status = $3, reference_no = $4, notes = $5
         WHERE id = $6 AND company_id = $7
         RETURNING *`,
        [nextDate, nextMode, nextStatus, nextRef, nextNotes, pay.id, session.companyId]
      );

      return upd.rows[0];
    });

    return NextResponse.json({ payment });
  } catch (err) {
    return handleApiError(err);
  }
}
