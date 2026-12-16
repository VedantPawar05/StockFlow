import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import { handleApiError, hashPassword, hashToken, HttpError } from '@/lib/server/auth';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`reset-password:${ip}`, 10, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Try again in ${rl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawToken = String(body.token || '').trim();
    const newPassword = String(body.newPassword || '');

    if (!rawToken) {
      throw new HttpError(400, 'Reset token is required.');
    }
    if (newPassword.length < 8) {
      throw new HttpError(400, 'Password must be at least 8 characters long.');
    }

    const tokenHash = hashToken(rawToken);
    const passwordHash = await hashPassword(newPassword);

    await withTransaction(async (client) => {
      const res = await client.query<{
        id: string;
        user_id: string;
        expires_at: string;
        used_at: string | null;
      }>(
        `SELECT id, user_id, expires_at, used_at
         FROM public.password_reset_tokens
         WHERE token_hash = $1
         FOR UPDATE`,
        [tokenHash]
      );

      const row = res.rows[0];
      if (!row) {
        throw new HttpError(400, 'Invalid password reset token.');
      }
      if (row.used_at) {
        throw new HttpError(400, 'Password reset token has already been used.');
      }
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        throw new HttpError(400, 'Password reset token has expired.');
      }

      await client.query(`UPDATE public.users SET password_hash = $1 WHERE id = $2`, [
        passwordHash,
        row.user_id,
      ]);
      await client.query(
        `UPDATE public.password_reset_tokens SET used_at = now() WHERE id = $1`,
        [row.id]
      );
      await client.query(`DELETE FROM public.sessions WHERE user_id = $1`, [row.user_id]);
    });

    return NextResponse.json({
      ok: true,
      message: 'Password has been reset. You can now sign in with your new password.',
    });
  } catch (err) {
    return handleApiError(err);
  }
}
