import { NextResponse } from 'next/server';
import { withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

const ASSIGNABLE_ROLES = ['admin', 'accountant', 'inventory_manager', 'viewer'] as const;

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, { allowedRoles: ['owner', 'admin'] });
    const rl = await checkRateLimit(`team-manage:${session.companyId}`, 30, 15 * 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = await request.json().catch(() => ({}));

    if (params.id === session.userId) {
      throw new HttpError(400, 'You cannot modify your own role or active status from team settings.');
    }

    await withTransaction(async (client) => {
      const targetRes = await client.query<{ role: string }>(
        `SELECT role FROM public.profiles WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [params.id, session.companyId]
      );
      const target = targetRes.rows[0];
      if (!target) throw new HttpError(404, 'Team member not found.');
      if (target.role === 'owner') {
        throw new HttpError(403, 'The company owner cannot be modified.');
      }
      if (target.role === 'admin' && session.role !== 'owner') {
        throw new HttpError(403, 'Only the company owner can modify admin accounts.');
      }

      if (body.role !== undefined) {
        const nextRole = String(body.role);
        if (!ASSIGNABLE_ROLES.includes(nextRole as (typeof ASSIGNABLE_ROLES)[number])) {
          throw new HttpError(400, 'Invalid role specified.');
        }
        if (nextRole === 'admin' && session.role !== 'owner') {
          throw new HttpError(403, 'Only the company owner can assign the admin role.');
        }
        await client.query(`UPDATE public.profiles SET role = $1 WHERE id = $2`, [
          nextRole,
          params.id,
        ]);
      }

      if (body.is_active !== undefined) {
        const nextActive = Boolean(body.is_active);
        await client.query(`UPDATE public.users SET is_active = $1 WHERE id = $2`, [
          nextActive,
          params.id,
        ]);
        if (!nextActive) {
          await client.query(`DELETE FROM public.sessions WHERE user_id = $1`, [params.id]);
        }
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, { allowedRoles: ['owner', 'admin'] });
    const rl = await checkRateLimit(`team-manage:${session.companyId}`, 30, 15 * 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const url = new URL(request.url);
    const kind = url.searchParams.get('kind') || 'member';

    if (kind === 'invitation') {
      const res = await withTransaction(async (client) => {
        return client.query(
          `UPDATE public.team_invitations
           SET revoked_at = now()
           WHERE id = $1 AND company_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL
           RETURNING id`,
          [params.id, session.companyId]
        );
      });
      if (res.rowCount === 0) throw new HttpError(404, 'Pending invitation not found.');
      return NextResponse.json({ ok: true });
    }

    if (params.id === session.userId) {
      throw new HttpError(400, 'You cannot remove your own account from the team.');
    }

    await withTransaction(async (client) => {
      const targetRes = await client.query<{ role: string }>(
        `SELECT role FROM public.profiles WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [params.id, session.companyId]
      );
      const target = targetRes.rows[0];
      if (!target) throw new HttpError(404, 'Team member not found.');
      if (target.role === 'owner') {
        throw new HttpError(403, 'The company owner cannot be removed.');
      }
      if (target.role === 'admin' && session.role !== 'owner') {
        throw new HttpError(403, 'Only the company owner can remove admin members.');
      }

      await client.query(`DELETE FROM public.profiles WHERE id = $1 AND company_id = $2`, [
        params.id,
        session.companyId,
      ]);
      await client.query(`DELETE FROM public.sessions WHERE user_id = $1`, [params.id]);
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
