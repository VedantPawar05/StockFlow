import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

const SORT_COLUMNS: Record<string, string> = {
  created_at: 'created_at',
  name: 'name',
  sku: 'sku',
  current_stock_qty: 'current_stock_qty',
  selling_price: 'selling_price',
};

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const url = new URL(request.url);
    const activeOnly = url.searchParams.get('activeOnly') === 'true';
    const pageParam = url.searchParams.get('page');
    const pageSizeParam = url.searchParams.get('pageSize');
    const q = (url.searchParams.get('q') || '').trim();
    const category = url.searchParams.get('category') || 'all';
    const status = url.searchParams.get('status') || 'all';
    const sortBy = SORT_COLUMNS[url.searchParams.get('sortBy') || 'created_at'] || 'created_at';
    const sortDir = url.searchParams.get('sortDir') === 'asc' ? 'ASC' : 'DESC';

    const whereParts: string[] = ['company_id = $1'];
    const params: unknown[] = [session.companyId];

    if (activeOnly) {
      whereParts.push('is_active = true');
    }
    if (q) {
      params.push(`%${q}%`);
      whereParts.push(`(name ILIKE $${params.length} OR sku ILIKE $${params.length} OR COALESCE(hsn_code, '') ILIKE $${params.length})`);
    }
    if (category && category !== 'all') {
      params.push(category);
      whereParts.push(`category = $${params.length}`);
    }
    if (status === 'In Stock') {
      whereParts.push('current_stock_qty > reorder_threshold');
    } else if (status === 'Low Stock') {
      whereParts.push('current_stock_qty > 0 AND current_stock_qty <= reorder_threshold');
    } else if (status === 'Out of Stock') {
      whereParts.push('current_stock_qty <= 0');
    } else if (status === 'LowOrOut') {
      whereParts.push('current_stock_qty <= reorder_threshold');
    }

    const whereSql = whereParts.join(' AND ');

    const [summaryRes, catRes, countRes] = await Promise.all([
      query<{
        total_count: string;
        total_stock_value: number;
        low_stock_count: string;
        out_of_stock_count: string;
      }>(
        `SELECT
            COUNT(*)::text AS total_count,
            COALESCE(SUM(current_stock_qty * COALESCE(NULLIF(cost_price, 0), selling_price)), 0) AS total_stock_value,
            COUNT(*) FILTER (WHERE current_stock_qty <= reorder_threshold)::text AS low_stock_count,
            COUNT(*) FILTER (WHERE current_stock_qty <= 0)::text AS out_of_stock_count
         FROM public.items
         WHERE company_id = $1`,
        [session.companyId]
      ),
      query<{ category: string }>(
        `SELECT DISTINCT category FROM public.items WHERE company_id = $1 ORDER BY category ASC`,
        [session.companyId]
      ),
      query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.items WHERE ${whereSql}`, params),
    ]);

    const total = Number(countRes.rows[0]?.cnt || 0);
    const summaryRow = summaryRes.rows[0];
    const summary = {
      totalCount: Number(summaryRow?.total_count || 0),
      totalStockValue: Number(summaryRow?.total_stock_value || 0),
      lowStockCount: Number(summaryRow?.low_stock_count || 0),
      outOfStockCount: Number(summaryRow?.out_of_stock_count || 0),
    };
    const categories = catRes.rows.map((r) => r.category || 'General');

    if (!pageParam) {
      const allRes = await query(
        `SELECT * FROM public.items WHERE ${whereSql} ORDER BY ${sortBy} ${sortDir}`,
        params
      );
      return NextResponse.json({
        items: allRes.rows,
        total,
        categories,
        summary,
      });
    }

    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam || 10) || 10));
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const parsedPage = Math.floor(Number(pageParam) || 1);
    const page = Math.min(totalPages, Math.max(1, parsedPage));
    const offset = (page - 1) * pageSize;

    const pagedRes = await query(
      `SELECT * FROM public.items
       WHERE ${whereSql}
       ORDER BY ${sortBy} ${sortDir}, id ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({
      items: pagedRes.rows,
      total,
      page,
      pageSize,
      totalPages,
      categories,
      summary,
    });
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
    const sku = String(body.sku || '').trim().toUpperCase();
    const category = String(body.category || 'General').trim() || 'General';
    const unitOfMeasure = String(body.unit_of_measure || 'PCS').trim() || 'PCS';
    const hsnCode = body.hsn_code ? String(body.hsn_code).trim() : null;
    const gstRate = Number(body.gst_rate ?? 18);
    const sellingPrice = Number(body.selling_price ?? 0);
    const costPrice = Number(body.cost_price ?? 0);
    const initialQty = Number(body.current_stock_qty ?? 0);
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
    if (!Number.isFinite(initialQty) || initialQty < 0) {
      throw new HttpError(400, 'Opening stock quantity cannot be negative.');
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

      let created;
      try {
        const insRes = await client.query(
          `INSERT INTO public.items (
              company_id, category_id, name, sku, category, unit_of_measure, hsn_code,
              gst_rate, selling_price, cost_price, current_stock_qty, reorder_threshold, is_active
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 0, $11, $12)
           RETURNING *`,
          [
            session.companyId,
            categoryId,
            name,
            sku,
            category,
            unitOfMeasure,
            hsnCode,
            gstRate,
            sellingPrice,
            costPrice,
            reorderThreshold,
            Boolean(isActive),
          ]
        );
        created = insRes.rows[0];
      } catch (err: unknown) {
        const pgErr = err as { code?: string };
        if (pgErr?.code === '23505') {
          throw new HttpError(409, `SKU "${sku}" already exists in your inventory.`);
        }
        throw err;
      }

      if (initialQty > 0) {
        await client.query(
          `INSERT INTO public.stock_movements (
              company_id, item_id, type, quantity, unit_cost, reference_type, reference_no, note, created_by
           )
           VALUES ($1, $2, 'in', $3, $4, 'opening_stock', 'OPENING', 'Opening stock upon SKU creation', $5)`,
          [session.companyId, created.id, initialQty, costPrice, session.userId]
        );
        created.current_stock_qty = initialQty;
      }

      return created;
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
