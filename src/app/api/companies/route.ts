import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { isValidGSTIN } from '@/lib/validation';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const res = await query(`SELECT * FROM public.companies WHERE id = $1 LIMIT 1`, [
      session.companyId,
    ]);
    return NextResponse.json({ company: res.rows[0] || null });
  } catch (err) {
    return handleApiError(err);
  }
}

// Bootstrap workspace for a newly registered authenticated user
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, { requireCompany: false });
    const rl = await checkRateLimit(`company-create:${session.userId}`, 5, 15 * 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = await request.json().catch(() => ({}));

    const companyName = String(body.companyName || '').trim();
    const ownerName =
      String(body.ownerName || '').trim() || session.fullName || session.email.split('@')[0] || 'Owner';
    const state = String(body.state || 'Maharashtra').trim() || 'Maharashtra';
    const gstin = body.gstin ? String(body.gstin).trim().toUpperCase() : null;

    if (!companyName) {
      throw new HttpError(400, 'Company name is required.');
    }
    if (gstin && !isValidGSTIN(gstin)) {
      throw new HttpError(400, 'GSTIN must be a valid 15-character format.');
    }

    const companyId = await withTransaction(async (client) => {
      const existing = await client.query<{ company_id: string }>(
        `SELECT company_id FROM public.profiles WHERE id = $1 LIMIT 1`,
        [session.userId]
      );
      if (existing.rowCount && existing.rowCount > 0) {
        return existing.rows[0].company_id;
      }

      const compRes = await client.query<{ id: string }>(
        `INSERT INTO public.companies (name, owner_name, email, state, gstin, gst_status)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
          companyName,
          ownerName,
          session.email,
          state,
          gstin,
          gstin ? 'Regular (GST Registered)' : 'Unregistered',
        ]
      );
      const newCompanyId = compRes.rows[0].id;

      await client.query(
        `INSERT INTO public.company_settings (company_id, company_name, state, gstin)
         VALUES ($1, $2, $3, $4)`,
        [newCompanyId, companyName, state, gstin]
      );

      await client.query(
        `INSERT INTO public.profiles (id, company_id, full_name, email, role)
         VALUES ($1, $2, $3, $4, 'owner')`,
        [session.userId, newCompanyId, ownerName, session.email]
      );

      const defaultCategories = [
        'Raw Materials',
        'Fasteners & Bolts',
        'Pipes & Tubes',
        'Bearings',
        'Industrial Seals',
        'General',
      ];
      for (const catName of defaultCategories) {
        await client.query(
          `INSERT INTO public.categories (company_id, name)
           VALUES ($1, $2)
           ON CONFLICT (company_id, name) DO NOTHING`,
          [newCompanyId, catName]
        );
      }

      return newCompanyId;
    });

    return NextResponse.json({ companyId }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
