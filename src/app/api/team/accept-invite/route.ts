import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import { handleApiError, hashToken, HttpError, requireAuth } from '@/lib/server/auth';
import { checkRateLimit, getClientIp, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, { requireCompany: false });
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`accept-invite:${session.userId}:${ip}`, 15, 15 * 60 * 1000, {
      failClosed: true,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = await request.json().catch(() => ({}));
    const rawToken = String(body.token || '').trim();

    if (!rawToken) {
      throw new HttpError(400, 'Invitation token is required.');
    }
    if (session.companyId) {
      throw new HttpError(409, 'Your account is already assigned to a company workspace.');
    }

    const tokenHash = hashToken(rawToken);

    const result = await withTransaction(async (client) => {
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
        [tokenHash]
      );

      const inv = invRes.rows[0];
      if (!inv) throw new HttpError(404, 'Invitation not found or invalid.');
      if (inv.revoked_at) throw new HttpError(400, 'This invitation has been revoked.');
      if (inv.accepted_at) throw new HttpError(400, 'This invitation has already been accepted.');
      if (new Date(inv.expires_at).getTime() <= Date.now()) {
        throw new HttpError(400, 'This invitation has expired.');
      }
      if (inv.email.toLowerCase() !== session.email.toLowerCase()) {
        throw new HttpError(403, 'This invitation was issued for a different email address.');
      }

      await client.query(
        `INSERT INTO public.profiles (id, company_id, full_name, email, role)
         VALUES ($1, $2, $3, $4, $5)`,
        [session.userId, inv.company_id, session.fullName, session.email, inv.role]
      );

      await client.query(
        `UPDATE public.team_invitations SET accepted_at = now() WHERE id = $1`,
        [inv.id]
      );

      return { companyId: inv.company_id, role: inv.role };
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
