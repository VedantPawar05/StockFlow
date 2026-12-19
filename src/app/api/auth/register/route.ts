import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import {
  attachSessionCookies,
  createSession,
  generateRandomToken,
  handleApiError,
  hashPassword,
  hashToken,
  HttpError,
} from '@/lib/server/auth';
import { sendVerificationEmail } from '@/lib/server/email';
import { checkRateLimit, getClientIp, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`register:${ip}`, 10, 15 * 60 * 1000, { failClosed: true });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl, `Too many registration attempts. Try again in ${rl.retryAfterSec}s.`);
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const fullName = String(body.fullName || '').trim() || email.split('@')[0] || 'User';
    const inviteToken = body.inviteToken ? String(body.inviteToken).trim() : null;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, 'A valid email address is required.');
    }
    if (password.length < 8) {
      throw new HttpError(400, 'Password must be at least 8 characters long.');
    }

    const passwordHash = await hashPassword(password);
    const rawVerifyToken = generateRandomToken(32);
    const verifyTokenHash = hashToken(rawVerifyToken);
    const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const { user, joinedCompany } = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT id FROM public.users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [email]
      );
      if (existing.rowCount && existing.rowCount > 0) {
        throw new HttpError(409, 'An account with this email already exists.');
      }

      const inserted = await client.query<{ id: string; email: string; full_name: string }>(
        `INSERT INTO public.users (email, password_hash, full_name, email_verified, is_active)
         VALUES ($1, $2, $3, false, true)
         RETURNING id, email, full_name`,
        [email, passwordHash, fullName]
      );

      const newUser = inserted.rows[0];
      await client.query(
        `INSERT INTO public.email_verification_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [newUser.id, verifyTokenHash, verifyExpires.toISOString()]
      );

      let hasCompany = false;
      if (inviteToken) {
        const invHash = hashToken(inviteToken);
        const invRes = await client.query<{
          id: string;
          company_id: string;
          email: string;
          role: string;
          expires_at: string;
          accepted_at: string | null;
          revoked_at: string | null;
        }>(
          `SELECT id, company_id, email, role, expires_at, accepted_at, revoked_at
           FROM public.team_invitations
           WHERE token_hash = $1
           FOR UPDATE`,
          [invHash]
        );
        const inv = invRes.rows[0];
        if (!inv || inv.revoked_at || inv.accepted_at || new Date(inv.expires_at).getTime() <= Date.now()) {
          throw new HttpError(400, 'Invitation link is invalid or expired.');
        }
        if (inv.email.toLowerCase() !== email.toLowerCase()) {
          throw new HttpError(403, 'You must register with the invited email address.');
        }
        await client.query(
          `INSERT INTO public.profiles (id, company_id, full_name, email, role)
           VALUES ($1, $2, $3, $4, $5)`,
          [newUser.id, inv.company_id, newUser.full_name, newUser.email, inv.role]
        );
        await client.query(
          `UPDATE public.team_invitations SET accepted_at = now() WHERE id = $1`,
          [inv.id]
        );
        hasCompany = true;
      }

      return { user: newUser, joinedCompany: hasCompany };
    });

    await sendVerificationEmail(user.email, user.full_name, rawVerifyToken).catch((err) => {
      console.error('[Email verification send warning]', err);
    });

    const requireVerify = process.env.REQUIRE_EMAIL_VERIFICATION === 'true';
    if (requireVerify) {
      return NextResponse.json(
        {
          requiresEmailVerification: true,
          message: 'Account created. Please verify your email address before signing in.',
        },
        { status: 201 }
      );
    }

    const { rawToken, csrfToken, expiresAt } = await createSession({
      userId: user.id,
      ipAddress: ip,
      userAgent: request.headers.get('user-agent') || undefined,
    });

    const response = NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          emailVerified: false,
        },
        csrfToken,
        needsOnboarding: !joinedCompany,
      },
      { status: 201 }
    );
    attachSessionCookies(response, rawToken, csrfToken, expiresAt);
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
