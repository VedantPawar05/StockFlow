import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';
import { Payment } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: { id: string } }) {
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
    const reason = String(body.reason || 'Payment reversed').trim() || 'Payment reversed';

    await withTransaction(async (client) => {
      const payRes = await client.query<Payment>(
        `SELECT * FROM public.payments WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [params.id, session.companyId]
      );
      const pay = payRes.rows[0];
      if (!pay) throw new HttpError(404, 'Payment not found.');
      if (pay.status === 'reversed') {
        throw new HttpError(400, 'Payment is already reversed.');
      }

      await client.query(
        `UPDATE public.payments
         SET status = 'reversed', reversed_at = now(), reversal_reason = $1
         WHERE id = $2`,
        [reason, pay.id]
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
