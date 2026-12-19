import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import {
  generateRandomToken,
  handleApiError,
  hashToken,
  HttpError,
  requireAuth,
} from '@/lib/server/auth';
import { sendTeamInviteEmail } from '@/lib/server/email';
import { checkRateLimit, getClientIp, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

const INVITABLE_ROLES = ['admin', 'accountant', 'inventory_manager', 'viewer'] as const;

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`team-invite:${ip}`, 20, 15 * 60 * 1000, { failClosed: true });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl, `Too many invite requests. Try again in ${rl.retryAfterSec}s.`);
    }

    const session = await requireAuth(request, { allowedRoles: ['owner', 'admin'] });
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const role = String(body.role || 'viewer');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, 'A valid email address is required.');
    }
    if (!INVITABLE_ROLES.includes(role as (typeof INVITABLE_ROLES)[number])) {
      throw new HttpError(400, 'Invalid role. Allowed: admin, accountant, inventory_manager, viewer.');
    }
    if (role === 'admin' && session.role !== 'owner') {
      throw new HttpError(403, 'Only the company owner can invite admin users.');
    }

    const rawToken = generateRandomToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const { invitation, companyName } = await withTransaction(async (client) => {
      const existingMember = await client.query(
        `SELECT id FROM public.profiles WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [email]
      );
      if (existingMember.rowCount && existingMember.rowCount > 0) {
        throw new HttpError(409, 'A user with this email already belongs to a workspace.');
      }

      const compRes = await client.query<{ name: string }>(
        `SELECT name FROM public.companies WHERE id = $1 LIMIT 1`,
        [session.companyId]
      );
      const compName = compRes.rows[0]?.name || 'StockFlow Workspace';

      await client.query(
        `UPDATE public.team_invitations
         SET revoked_at = now()
         WHERE company_id = $1 AND LOWER(email) = LOWER($2) AND accepted_at IS NULL AND revoked_at IS NULL`,
        [session.companyId, email]
      );

      const ins = await client.query(
        `INSERT INTO public.team_invitations (company_id, email, role, token_hash, invited_by, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, company_id, email, role, expires_at, created_at`,
        [session.companyId, email, role, tokenHash, session.userId, expiresAt.toISOString()]
      );

      return { invitation: ins.rows[0], companyName: compName };
    });

    await sendTeamInviteEmail({
      email,
      companyName,
      inviterName: session.fullName,
      role,
      rawToken,
    }).catch((err) => {
      console.error('[Team invite email warning]', err);
    });

    return NextResponse.json({ invitation }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
