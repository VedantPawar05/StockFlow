import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import {
  generateRandomToken,
  handleApiError,
  hashToken,
  requireAuth,
} from '@/lib/server/auth';
import { sendVerificationEmail } from '@/lib/server/email';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`resend-verify:${ip}`, 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Try again in ${rl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const session = await requireAuth(request, { requireCompany: false });
    if (session.emailVerified) {
      return NextResponse.json({ message: 'Email is already verified.' });
    }

    const rawToken = generateRandomToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await query(
      `INSERT INTO public.email_verification_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [session.userId, tokenHash, expiresAt.toISOString()]
    );

    await sendVerificationEmail(session.email, session.fullName, rawToken);
    return NextResponse.json({ ok: true, message: 'Verification email sent.' });
  } catch (err) {
    return handleApiError(err);
  }
}
