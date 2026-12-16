import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { isValidGSTIN, isValidPhone, isValidPincode } from '@/lib/validation';
import { Party } from '@/types/database';
import { round2 } from '@/lib/gst';

export const dynamic = 'force-dynamic';

const SORT_COLUMNS: Record<string, string> = {
  name: 'p.name',
  created_at: 'p.created_at',
  state: 'p.state',
};

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const url = new URL(request.url);
    const filterType = url.searchParams.get('type');
    const withBalances = url.searchParams.get('withBalances') === 'true';
    const activeOnly = url.searchParams.get('activeOnly') === 'true';
    const activeStatus = url.searchParams.get('activeStatus') || 'all';
    const stateFilter = url.searchParams.get('state') || 'all';
    const q = (url.searchParams.get('q') || '').trim();
    const pageParam = url.searchParams.get('page');
    const pageSizeParam = url.searchParams.get('pageSize');
    const sortBy = SORT_COLUMNS[url.searchParams.get('sortBy') || 'name'] || 'p.name';
    const sortDir = url.searchParams.get('sortDir') === 'desc' ? 'DESC' : 'ASC';

    const params: unknown[] = [session.companyId];
    const whereParts: string[] = ['p.company_id = $1'];

    if (filterType === 'customer' || filterType === 'supplier') {
      params.push(filterType);
      whereParts.push(`(p.type = $${params.length} OR p.type = 'both')`);
    }
    if (activeOnly || activeStatus === 'active') {
      whereParts.push('p.is_active = true');
    } else if (activeStatus === 'inactive') {
      whereParts.push('p.is_active = false');
    }
    if (stateFilter && stateFilter !== 'all') {
      params.push(stateFilter);
      whereParts.push(`p.state = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      whereParts.push(
        `(p.name ILIKE $${params.length} OR COALESCE(p.phone, '') ILIKE $${params.length} OR COALESCE(p.gstin, '') ILIKE $${params.length} OR COALESCE(p.contact_person, '') ILIKE $${params.length})`
      );
    }

    const whereSql = whereParts.join(' AND ');

    const balanceCte = `
      WITH inv_totals AS (
        SELECT party_id, COALESCE(SUM(grand_total), 0) AS invoiced
        FROM public.invoices
        WHERE company_id = $1 AND status NOT IN ('draft', 'cancelled')
        GROUP BY party_id
      ),
      grn_totals AS (
        SELECT sm.party_id,
               COALESCE(SUM(sm.quantity * COALESCE(sm.unit_cost, i.cost_price, 0)), 0) AS grn_payable
        FROM public.stock_movements sm
        LEFT JOIN public.items i ON i.id = sm.item_id
        WHERE sm.company_id = $1
          AND sm.type = 'in'
          AND sm.reference_type = 'purchase_receipt'
          AND sm.party_id IS NOT NULL
        GROUP BY sm.party_id
      ),
      pay_totals AS (
        SELECT party_id,
               COALESCE(SUM(CASE WHEN payment_type = 'received' THEN amount ELSE 0 END), 0) AS rec,
               COALESCE(SUM(CASE WHEN payment_type = 'paid' THEN amount ELSE 0 END), 0) AS paid
        FROM public.payments
        WHERE company_id = $1 AND status = 'completed'
        GROUP BY party_id
      ),
      party_nets AS (
        SELECT p.*,
               ROUND((
                 (CASE WHEN p.opening_balance_type = 'payable' OR (p.type = 'supplier' AND p.opening_balance_type IS NULL) THEN -1 ELSE 1 END) * COALESCE(p.opening_balance, 0)
                 + COALESCE(it.invoiced, 0)
                 - COALESCE(gt.grn_payable, 0)
                 - COALESCE(pt.rec, 0)
                 + COALESCE(pt.paid, 0)
               )::numeric, 2) AS net_balance
        FROM public.parties p
        LEFT JOIN inv_totals it ON it.party_id = p.id
        LEFT JOIN grn_totals gt ON gt.party_id = p.id
        LEFT JOIN pay_totals pt ON pt.party_id = p.id
        WHERE p.company_id = $1
      )
    `;

    const [statesRes, summaryRes, countRes] = await Promise.all([
      query<{ state: string }>(
        `SELECT DISTINCT state FROM public.parties WHERE company_id = $1 AND state IS NOT NULL ORDER BY state ASC`,
        [session.companyId]
      ),
      query<{
        total_count: string;
        active_count: string;
        customers_count: string;
        suppliers_count: string;
        total_receivables: number;
        total_payables: number;
      }>(
        `${balanceCte}
         SELECT
           COUNT(*)::text AS total_count,
           COUNT(*) FILTER (WHERE is_active = true)::text AS active_count,
           COUNT(*) FILTER (WHERE type IN ('customer', 'both'))::text AS customers_count,
           COUNT(*) FILTER (WHERE type IN ('supplier', 'both'))::text AS suppliers_count,
           COALESCE(SUM(CASE WHEN net_balance > 0 THEN net_balance ELSE 0 END), 0) AS total_receivables,
           COALESCE(SUM(CASE WHEN net_balance < 0 THEN ABS(net_balance) ELSE 0 END), 0) AS total_payables
         FROM party_nets`,
        [session.companyId]
      ),
      query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM public.parties p WHERE ${whereSql}`, params),
    ]);

    const total = Number(countRes.rows[0]?.cnt || 0);
    const sr = summaryRes.rows[0];
    const summary = {
      totalCount: Number(sr?.total_count || 0),
      activeCount: Number(sr?.active_count || 0),
      customersCount: Number(sr?.customers_count || 0),
      suppliersCount: Number(sr?.suppliers_count || 0),
      totalReceivables: round2(Number(sr?.total_receivables || 0)),
      totalPayables: round2(Number(sr?.total_payables || 0)),
    };
    const availableStates = statesRes.rows.map((r) => r.state);

    const mapBalanceRow = (row: Party & { net_balance?: number }): Party => {
      if (!withBalances) return row;
      const net = round2(Number(row.net_balance || 0));
      const direction: 'receivable' | 'payable' | 'settled' =
        net > 0 ? 'receivable' : net < 0 ? 'payable' : 'settled';
      const cleaned = { ...row };
      delete cleaned.net_balance;
      return {
        ...cleaned,
        outstanding_balance: Math.abs(net),
        balance_direction: direction,
      };
    };

    const selectSql = withBalances
      ? `${balanceCte} SELECT p.* FROM party_nets p WHERE ${whereSql} ORDER BY ${sortBy} ${sortDir}, p.id ASC`
      : `SELECT p.* FROM public.parties p WHERE ${whereSql} ORDER BY ${sortBy} ${sortDir}, p.id ASC`;

    if (!pageParam) {
      const res = await query<Party & { net_balance?: number }>(selectSql, params);
      return NextResponse.json({
        parties: res.rows.map(mapBalanceRow),
        total,
        availableStates,
        summary,
      });
    }

    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam || 8) || 8));
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const parsedPage = Math.floor(Number(pageParam) || 1);
    const page = Math.min(totalPages, Math.max(1, parsedPage));
    const offset = (page - 1) * pageSize;

    const pagedRes = await query<Party & { net_balance?: number }>(
      `${selectSql} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({
      parties: pagedRes.rows.map(mapBalanceRow),
      total,
      page,
      pageSize,
      totalPages,
      availableStates,
      summary,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, {
      allowedRoles: ['owner', 'admin', 'accountant'],
    });
    const body = await request.json().catch(() => ({}));

    const type = String(body.type || 'customer');
    const name = String(body.name || '').trim();
    const contactPerson = body.contact_person ? String(body.contact_person).trim() : null;
    const gstin = body.gstin ? String(body.gstin).trim().toUpperCase() : null;
    const phone = body.phone ? String(body.phone).trim() : null;
    const email = body.email ? String(body.email).trim() : null;
    const address = body.address ? String(body.address).trim() : null;
    const city = body.city ? String(body.city).trim() : null;
    const state = String(body.state || 'Maharashtra').trim() || 'Maharashtra';
    const pincode = body.pincode ? String(body.pincode).trim() : null;
    const openingBalance = Number(body.opening_balance ?? 0);
    const openingBalanceType =
      body.opening_balance_type === 'payable' ||
      (type === 'supplier' && !body.opening_balance_type)
        ? 'payable'
        : 'receivable';
    const isActive = body.is_active ?? true;

    if (!name) throw new HttpError(400, 'Party name is required.');
    if (!['customer', 'supplier', 'both'].includes(type)) {
      throw new HttpError(400, 'Invalid party type.');
    }
    if (gstin && !isValidGSTIN(gstin)) throw new HttpError(400, 'Invalid GSTIN format.');
    if (phone && !isValidPhone(phone)) throw new HttpError(400, 'Invalid phone number.');
    if (pincode && !isValidPincode(pincode)) throw new HttpError(400, 'Invalid PIN code.');
    if (!Number.isFinite(openingBalance) || openingBalance < 0) {
      throw new HttpError(400, 'Opening balance cannot be negative.');
    }

    const res = await query<Party>(
      `INSERT INTO public.parties (
          company_id, type, name, contact_person, gstin, phone, email,
          address, city, state, pincode, opening_balance, opening_balance_type, is_active
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [
        session.companyId,
        type,
        name,
        contactPerson,
        gstin,
        phone,
        email,
        address,
        city,
        state,
        pincode,
        openingBalance,
        openingBalanceType,
        Boolean(isActive),
      ]
    );

    return NextResponse.json({ party: res.rows[0] }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
