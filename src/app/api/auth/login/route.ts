import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import {
  attachSessionCookies,
  createSession,
  handleApiError,
  HttpError,
  verifyPassword,
} from '@/lib/server/auth';
import { checkRateLimit, getClientIp, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`login:${ip}`, 15, 15 * 60 * 1000, { failClosed: true });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl, `Too many login attempts. Try again in ${rl.retryAfterSec}s.`);
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      throw new HttpError(400, 'Email and password are required.');
    }

    const userRes = await query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      email_verified: boolean;
      is_active: boolean;
    }>(
      `SELECT id, email, password_hash, full_name, email_verified, is_active
       FROM public.users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email]
    );

    const user = userRes.rows[0];
    if (!user) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    if (!user.is_active) {
      throw new HttpError(403, 'This account has been deactivated. Contact your company administrator.');
    }

    if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !user.email_verified) {
      throw new HttpError(403, 'Please verify your email address before signing in.');
    }

    await query(`UPDATE public.users SET last_login_at = now() WHERE id = $1`, [user.id]);

    const { rawToken, csrfToken, expiresAt } = await createSession({
      userId: user.id,
      ipAddress: ip,
      userAgent: request.headers.get('user-agent') || undefined,
    });

    const profRes = await query<{ company_id: string }>(
      `SELECT company_id FROM public.profiles WHERE id = $1 LIMIT 1`,
      [user.id]
    );

    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        emailVerified: user.email_verified,
      },
      csrfToken,
      needsOnboarding: profRes.rowCount === 0,
    });

    attachSessionCookies(response, rawToken, csrfToken, expiresAt);
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
