import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, requireAuth } from '@/lib/server/auth';
import { TeamInvitation, TeamMember } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin'],
      skipCsrf: true,
    });

    const [membersRes, invitesRes] = await Promise.all([
      query<TeamMember>(
        `SELECT p.id, p.company_id, p.full_name, p.email, p.role,
                u.is_active, u.email_verified, u.last_login_at, p.created_at
         FROM public.profiles p
         JOIN public.users u ON u.id = p.id
         WHERE p.company_id = $1
         ORDER BY
           CASE p.role
             WHEN 'owner' THEN 1
             WHEN 'admin' THEN 2
             WHEN 'accountant' THEN 3
             WHEN 'inventory_manager' THEN 4
             ELSE 5
           END ASC,
           p.full_name ASC`,
        [session.companyId]
      ),
      query<TeamInvitation>(
        `SELECT id, company_id, email, role, expires_at, accepted_at, revoked_at, created_at
         FROM public.team_invitations
         WHERE company_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL
         ORDER BY created_at DESC`,
        [session.companyId]
      ),
    ]);

    return NextResponse.json({
      members: membersRes.rows,
      invitations: invitesRes.rows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
