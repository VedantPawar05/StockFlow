import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'inventory_manager'],
    });
    const body = await request.json().catch(() => ({}));

    const name = String(body.name || '').trim();
    const sku = String(body.sku || '').trim().toUpperCase();
    const category = String(body.category || 'General').trim() || 'General';
    const unitOfMeasure = String(body.unit_of_measure || 'PCS').trim() || 'PCS';
    const hsnCode = body.hsn_code ? String(body.hsn_code).trim() : null;
    const gstRate = Number(body.gst_rate ?? 18);
    const sellingPrice = Number(body.selling_price ?? 0);
    const costPrice = Number(body.cost_price ?? 0);
    const reorderThreshold = Number(body.reorder_threshold ?? 0);
    const isActive = body.is_active ?? true;

    if (!name || !sku) {
      throw new HttpError(400, 'Item name and SKU are required.');
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      throw new HttpError(400, 'Selling price cannot be negative.');
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      throw new HttpError(400, 'Cost price cannot be negative.');
    }
    if (!Number.isFinite(reorderThreshold) || reorderThreshold < 0) {
      throw new HttpError(400, 'Reorder threshold cannot be negative.');
    }

    const item = await withTransaction(async (client) => {
      const catRes = await client.query<{ id: string }>(
        `INSERT INTO public.categories (company_id, name)
         VALUES ($1, $2)
         ON CONFLICT (company_id, name) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [session.companyId, category]
      );
      const categoryId = catRes.rows[0].id;

      try {
        const upd = await client.query(
          `UPDATE public.items
           SET name = $1, sku = $2, category = $3, category_id = $4,
               unit_of_measure = $5, hsn_code = $6, gst_rate = $7,
               selling_price = $8, cost_price = $9, reorder_threshold = $10, is_active = $11
           WHERE id = $12 AND company_id = $13
           RETURNING *`,
          [
            name,
            sku,
            category,
            categoryId,
            unitOfMeasure,
            hsnCode,
            gstRate,
            sellingPrice,
            costPrice,
            reorderThreshold,
            Boolean(isActive),
            params.id,
            session.companyId,
          ]
        );
        if (upd.rowCount === 0) {
          throw new HttpError(404, 'Inventory item not found.');
        }
        return upd.rows[0];
      } catch (err: unknown) {
        const pgErr = err as { code?: string };
        if (pgErr?.code === '23505') {
          throw new HttpError(409, `SKU "${sku}" already exists in your inventory.`);
        }
        throw err;
      }
    });

    return NextResponse.json({ item });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'inventory_manager'],
    });

    const res = await query(
      `DELETE FROM public.items WHERE id = $1 AND company_id = $2 RETURNING id`,
      [params.id, session.companyId]
    );
    if (res.rowCount === 0) {
      throw new HttpError(404, 'Inventory item not found.');
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
