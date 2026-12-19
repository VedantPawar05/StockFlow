import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import { handleApiError, hashToken, HttpError } from '@/lib/server/auth';
import { checkRateLimit, getClientIp, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

async function verifyToken(rawToken: string) {
  if (!rawToken) {
    throw new HttpError(400, 'Verification token is required.');
  }

  const tokenHash = hashToken(rawToken);

  return withTransaction(async (client) => {
    const res = await client.query<{
      id: string;
      user_id: string;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT id, user_id, expires_at, used_at
       FROM public.email_verification_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    const row = res.rows[0];
    if (!row) {
      throw new HttpError(400, 'Invalid email verification token.');
    }
    if (row.used_at) {
      throw new HttpError(400, 'Verification token has already been used.');
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new HttpError(400, 'Verification token has expired. Request a new one.');
    }

    await client.query(`UPDATE public.users SET email_verified = true WHERE id = $1`, [row.user_id]);
    await client.query(
      `UPDATE public.email_verification_tokens SET used_at = now() WHERE id = $1`,
      [row.id]
    );
    return { verified: true };
  });
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`verify-email:${ip}`, 15, 15 * 60 * 1000, { failClosed: true });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl, `Too many verification attempts. Try again in ${rl.retryAfterSec}s.`);
    }

    const body = await request.json().catch(() => ({}));
    const result = await verifyToken(String(body.token || '').trim());
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function GET(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`verify-email:${ip}`, 15, 15 * 60 * 1000, { failClosed: true });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl, `Too many verification attempts. Try again in ${rl.retryAfterSec}s.`);
    }

    const url = new URL(request.url);
    const token = url.searchParams.get('token') || '';
    const result = await verifyToken(token.trim());
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
