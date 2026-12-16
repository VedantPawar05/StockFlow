import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { generateRandomToken, handleApiError, hashToken, HttpError } from '@/lib/server/auth';
import { sendPasswordResetEmail } from '@/lib/server/email';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`forgot-password:${ip}`, 8, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Try again in ${rl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) {
      throw new HttpError(400, 'Email address is required.');
    }

    const userRes = await query<{ id: string; email: string; full_name: string; is_active: boolean }>(
      `SELECT id, email, full_name, is_active FROM public.users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email]
    );

    const user = userRes.rows[0];
    if (user && user.is_active) {
      const rawToken = generateRandomToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await query(
        `INSERT INTO public.password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, tokenHash, expiresAt.toISOString()]
      );

      await sendPasswordResetEmail(user.email, user.full_name, rawToken).catch((err) => {
        console.error('[Password reset email warning]', err);
      });
    }

    return NextResponse.json({
      ok: true,
      message: 'If an active account exists for that email, a password reset link has been sent.',
    });
  } catch (err) {
    return handleApiError(err);
  }
}
