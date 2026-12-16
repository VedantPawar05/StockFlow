import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const res = await query(
      `SELECT * FROM public.categories WHERE company_id = $1 ORDER BY name ASC`,
      [session.companyId]
    );
    return NextResponse.json({ categories: res.rows });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'inventory_manager'],
    });
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || '').trim();
    const description = body.description ? String(body.description).trim() : null;

    if (!name) {
      throw new HttpError(400, 'Category name is required.');
    }

    const res = await query(
      `INSERT INTO public.categories (company_id, name, description)
       VALUES ($1, $2, $3)
       ON CONFLICT (company_id, name) DO UPDATE SET description = COALESCE(EXCLUDED.description, categories.description)
       RETURNING *`,
      [session.companyId, name, description]
    );

    return NextResponse.json({ category: res.rows[0] }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
