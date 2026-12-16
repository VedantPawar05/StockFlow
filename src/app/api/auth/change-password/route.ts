import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import {
  handleApiError,
  hashPassword,
  HttpError,
  requireAuth,
  verifyPassword,
} from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, { requireCompany: false });
    const body = await request.json().catch(() => ({}));
    const currentPassword = body.currentPassword ? String(body.currentPassword) : null;
    const newPassword = String(body.newPassword || '');

    if (newPassword.length < 8) {
      throw new HttpError(400, 'New password must be at least 8 characters long.');
    }

    const newHash = await hashPassword(newPassword);

    await withTransaction(async (client) => {
      const userRes = await client.query<{ password_hash: string }>(
        `SELECT password_hash FROM public.users WHERE id = $1 FOR UPDATE`,
        [session.userId]
      );
      const user = userRes.rows[0];
      if (!user) throw new HttpError(404, 'User not found.');

      if (currentPassword !== null) {
        const ok = await verifyPassword(currentPassword, user.password_hash);
        if (!ok) throw new HttpError(400, 'Current password is incorrect.');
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
