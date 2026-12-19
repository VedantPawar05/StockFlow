import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import {
  handleApiError,
  hashPassword,
  HttpError,
  requireAuth,
  verifyPassword,
} from '@/lib/server/auth';
import { checkRateLimit, getClientIp, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, { requireCompany: false });
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`change-password:${session.userId}:${ip}`, 10, 15 * 60 * 1000, {
      failClosed: true,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = await request.json().catch(() => ({}));
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword) {
      throw new HttpError(400, 'Current password is required.');
    }
    if (newPassword.length < 8) {
      throw new HttpError(400, 'New password must be at least 8 characters long.');
    }
    if (newPassword === currentPassword) {
      throw new HttpError(400, 'New password must be different from your current password.');
    }

    const newHash = await hashPassword(newPassword);

    await withTransaction(async (client) => {
      const userRes = await client.query<{ password_hash: string }>(
        `SELECT password_hash FROM public.users WHERE id = $1 FOR UPDATE`,
        [session.userId]
      );
      const user = userRes.rows[0];
      if (!user) throw new HttpError(404, 'User not found.');

      const ok = await verifyPassword(currentPassword, user.password_hash);
      if (!ok) {
        throw new HttpError(400, 'Current password is incorrect.');
      }

      await client.query(`UPDATE public.users SET password_hash = $1 WHERE id = $2`, [
        newHash,
        session.userId,
      ]);

      // Invalidate other sessions for security while keeping current session active
      await client.query(`DELETE FROM public.sessions WHERE user_id = $1 AND id <> $2`, [
        session.userId,
        session.sessionId,
      ]);
    });

    return NextResponse.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    return handleApiError(err);
  }
}
