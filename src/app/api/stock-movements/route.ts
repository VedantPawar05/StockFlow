import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const url = new URL(request.url);
    const itemId = url.searchParams.get('itemId');
    const type = url.searchParams.get('type');
    const q = (url.searchParams.get('q') || '').trim();
    const pageParam = url.searchParams.get('page');
    const pageSizeParam = url.searchParams.get('pageSize');

    const params: unknown[] = [session.companyId];
    const whereParts: string[] = ['sm.company_id = $1'];

    if (itemId) {
      params.push(itemId);
      whereParts.push(`sm.item_id = $${params.length}`);
    }
    if (type === 'in' || type === 'out') {
      params.push(type);
      whereParts.push(`sm.type = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      whereParts.push(
        `(COALESCE(sm.reference_no, '') ILIKE $${params.length} OR COALESCE(sm.note, '') ILIKE $${params.length} OR COALESCE(i.name, '') ILIKE $${params.length} OR COALESCE(i.sku, '') ILIKE $${params.length})`
      );
    }

    const whereSql = whereParts.join(' AND ');

    const countRes = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM public.stock_movements sm
       LEFT JOIN public.items i ON i.id = sm.item_id
       WHERE ${whereSql}`,
      params
    );
    const total = Number(countRes.rows[0]?.cnt || 0);

    const baseSelect = `
      SELECT sm.*,
             row_to_json(i.*) AS item,
             row_to_json(p.*) AS party
      FROM public.stock_movements sm
      LEFT JOIN public.items i ON i.id = sm.item_id
      LEFT JOIN public.parties p ON p.id = sm.party_id
      WHERE ${whereSql}
      ORDER BY sm.created_at DESC, sm.id ASC
    `;

    if (!pageParam) {
      const res = await query(baseSelect, params);
      return NextResponse.json({ movements: res.rows, total });
    }

    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam || 10) || 10));
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const parsedPage = Math.floor(Number(pageParam) || 1);
    const page = Math.min(totalPages, Math.max(1, parsedPage));
    const offset = (page - 1) * pageSize;

    const pagedRes = await query(
      `${baseSelect} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({
      movements: pagedRes.rows,
      total,
      page,
      pageSize,
      totalPages,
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
    const rl = await checkRateLimit(`stock-write:${session.companyId}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = await request.json().catch(() => ({}));

    const itemId = String(body.itemId || '');
    const type = String(body.type || '');
    const quantity = Number(body.quantity ?? 0);
    const referenceType = String(body.referenceType || 'manual_adjustment');
    const partyId = body.partyId ? String(body.partyId) : null;
    const unitCost =
      body.unitCost !== undefined && body.unitCost !== null && body.unitCost !== ''
        ? Number(body.unitCost)
        : null;
    const referenceNo = body.referenceNo ? String(body.referenceNo).trim() : null;
    const warehouseShed = body.warehouseShed
      ? String(body.warehouseShed).trim()
      : 'Main Warehouse';
    const note = body.note ? String(body.note).trim() : null;

    if (!itemId) throw new HttpError(400, 'Item is required.');
    if (!['in', 'out'].includes(type)) throw new HttpError(400, 'Invalid movement type.');
    if (!['purchase_receipt', 'manual_adjustment', 'opening_stock'].includes(referenceType)) {
      throw new HttpError(400, 'Invalid stock movement reference type.');
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new HttpError(400, 'Quantity must be greater than zero.');
    }
    if (unitCost !== null && (!Number.isFinite(unitCost) || unitCost < 0)) {
      throw new HttpError(400, 'Unit cost cannot be negative.');
    }

    const movement = await withTransaction(async (client) => {
      const itemRes = await client.query<{ id: string }>(
        `SELECT id FROM public.items WHERE id = $1 AND company_id = $2 LIMIT 1`,
        [itemId, session.companyId]
      );
      if (itemRes.rowCount === 0) {
        throw new HttpError(404, 'Item not found in your company.');
      }

      if (partyId) {
        const partyRes = await client.query<{ id: string }>(
          `SELECT id FROM public.parties WHERE id = $1 AND company_id = $2 LIMIT 1`,
          [partyId, session.companyId]
        );
        if (partyRes.rowCount === 0) {
          throw new HttpError(404, 'Supplier/party not found in your company.');
        }
      }

      const ins = await client.query(
        `INSERT INTO public.stock_movements (
            company_id, item_id, party_id, type, quantity, unit_cost,
            reference_type, reference_no, warehouse_shed, note, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [
          session.companyId,
          itemId,
          partyId,
          type,
          quantity,
          unitCost,
          referenceType,
          referenceNo,
          warehouseShed || 'Main Warehouse',
          note,
          session.userId,
        ]
      );

      return ins.rows[0];
    });

    return NextResponse.json({ movement }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
