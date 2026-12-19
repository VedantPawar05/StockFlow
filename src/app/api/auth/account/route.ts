import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import {
  clearSessionCookies,
  handleApiError,
  HttpError,
  requireAuth,
} from '@/lib/server/auth';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  try {
    const session = await requireAuth(request, { requireCompany: false });
    const rl = await checkRateLimit(`account:${session.userId}`, 10, 15 * 60 * 1000, { failClosed: true });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || '');
    const targetUserId = body.targetUserId ? String(body.targetUserId) : session.userId;

    if (action === 'deactivate') {
      const isSelf = targetUserId === session.userId;
      if (!isSelf) {
        if (!session.companyId || !['owner', 'admin'].includes(session.role || '')) {
          throw new HttpError(403, 'Only owners or admins can deactivate other users.');
        }
      }

      await withTransaction(async (client) => {
        if (!isSelf) {
          const check = await client.query<{ role: string }>(
            `SELECT role FROM public.profiles WHERE id = $1 AND company_id = $2 LIMIT 1`,
            [targetUserId, session.companyId]
          );
          if (check.rowCount === 0) throw new HttpError(404, 'User not found in your company.');
          if (check.rows[0].role === 'owner') {
            throw new HttpError(400, 'Company owner account cannot be deactivated by another user.');
          }
        }

        await client.query(`UPDATE public.users SET is_active = false WHERE id = $1`, [targetUserId]);
        await client.query(`DELETE FROM public.sessions WHERE user_id = $1`, [targetUserId]);
      });

      const response = NextResponse.json({ ok: true, isActive: false });
      if (isSelf) clearSessionCookies(response);
      return response;
    }

    if (action === 'reactivate') {
      if (!session.companyId || !['owner', 'admin'].includes(session.role || '')) {
        throw new HttpError(403, 'Only owners or admins can reactivate accounts.');
      }

      const res = await withTransaction(async (client) => {
        const check = await client.query(
          `SELECT id FROM public.profiles WHERE id = $1 AND company_id = $2 LIMIT 1`,
          [targetUserId, session.companyId]
        );
        if (check.rowCount === 0) throw new HttpError(404, 'User not found in your company.');
        await client.query(`UPDATE public.users SET is_active = true WHERE id = $1`, [targetUserId]);
        return { ok: true, isActive: true };
      });

      return NextResponse.json(res);
    }

    throw new HttpError(400, 'Unsupported account action.');
  } catch (err) {
    return handleApiError(err);
  }
}
