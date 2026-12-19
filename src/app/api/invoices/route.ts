import { NextResponse } from 'next/server';
import { query, withTransaction } from '@/lib/server/db';
import { handleApiError, HttpError, requireAuth } from '@/lib/server/auth';
import { formatLocalDate, getTodayIso, normalizeInvoiceStatus } from '@/lib/server/accounting';
import { SaveInvoiceInput, saveInvoiceTransaction } from '@/lib/server/invoices';
import { checkRateLimit, rateLimitErrorResponse } from '@/lib/server/rate-limit';
import { round2 } from '@/lib/gst';
import { Invoice } from '@/types/database';

export const dynamic = 'force-dynamic';

const SORT_COLUMNS: Record<string, string> = {
  created_at: 'inv.created_at',
  invoice_date: 'inv.invoice_date',
  due_date: 'inv.due_date',
  grand_total: 'inv.grand_total',
  invoice_number: 'inv.invoice_number',
};

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim();
    const statusFilter = url.searchParams.get('status') || 'all';
    const dateFilter = url.searchParams.get('dateFilter') || 'all';
    const pageParam = url.searchParams.get('page');
    const pageSizeParam = url.searchParams.get('pageSize');
    const sortBy = SORT_COLUMNS[url.searchParams.get('sortBy') || 'created_at'] || 'inv.created_at';
    const sortDir = url.searchParams.get('sortDir') === 'asc' ? 'ASC' : 'DESC';

    const todayStr = getTodayIso();
    const params: unknown[] = [session.companyId, todayStr];
    const effectiveStatusSql = `CASE WHEN inv.status IN ('unpaid', 'partial') AND inv.due_date IS NOT NULL AND inv.due_date < $2 THEN 'overdue' ELSE inv.status END`;

    const whereParts: string[] = ['inv.company_id = $1'];

    if (q) {
      params.push(`%${q}%`);
      whereParts.push(
        `(inv.invoice_number ILIKE $${params.length} OR COALESCE(p.name, '') ILIKE $${params.length})`
      );
    }
    if (statusFilter && statusFilter !== 'all') {
      params.push(statusFilter);
      whereParts.push(`(${effectiveStatusSql}) = $${params.length}`);
    }
    if (dateFilter === '7d') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      params.push(formatLocalDate(d));
      whereParts.push(`inv.invoice_date >= $${params.length}`);
    } else if (dateFilter === '30d') {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      params.push(formatLocalDate(d));
      whereParts.push(`inv.invoice_date >= $${params.length}`);
    } else if (dateFilter === 'month') {
      params.push(`${todayStr.slice(0, 7)}-01`);
      whereParts.push(`inv.invoice_date >= $${params.length}`);
    }

    const whereSql = whereParts.join(' AND ');

    const [summaryRes, countRes] = await Promise.all([
      query<{
        total_count: string;
        draft_count: string;
        active_count: string;
        paid_count: string;
        open_count: string;
        total_sales: number;
        total_tax: number;
        total_paid: number;
        total_outstanding: number;
        overdue_amount: number;
      }>(
        `SELECT
           COUNT(*)::text AS total_count,
           COUNT(*) FILTER (WHERE inv.status = 'draft')::text AS draft_count,
           COUNT(*) FILTER (WHERE inv.status NOT IN ('draft', 'cancelled'))::text AS active_count,
           COUNT(*) FILTER (WHERE inv.status = 'paid')::text AS paid_count,
           COUNT(*) FILTER (WHERE inv.status NOT IN ('draft', 'cancelled', 'paid'))::text AS open_count,
           COALESCE(SUM(CASE WHEN inv.status NOT IN ('draft', 'cancelled') THEN inv.grand_total ELSE 0 END), 0) AS total_sales,
           COALESCE(SUM(CASE WHEN inv.status NOT IN ('draft', 'cancelled') THEN inv.total_tax ELSE 0 END), 0) AS total_tax,
           COALESCE(SUM(CASE WHEN inv.status NOT IN ('draft', 'cancelled') THEN inv.paid_amount ELSE 0 END), 0) AS total_paid,
           COALESCE(SUM(CASE WHEN inv.status NOT IN ('draft', 'cancelled') THEN GREATEST(0, inv.grand_total - inv.paid_amount) ELSE 0 END), 0) AS total_outstanding,
           COALESCE(SUM(CASE WHEN (${effectiveStatusSql}) = 'overdue' THEN GREATEST(0, inv.grand_total - inv.paid_amount) ELSE 0 END), 0) AS overdue_amount
         FROM public.invoices inv
         WHERE inv.company_id = $1`,
        [session.companyId, todayStr]
      ),
      query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM public.invoices inv
         LEFT JOIN public.parties p ON p.id = inv.party_id
         WHERE ${whereSql}`,
        params
      ),
    ]);

    const total = Number(countRes.rows[0]?.cnt || 0);
    const sr = summaryRes.rows[0];
    const summary = {
      totalCount: Number(sr?.total_count || 0),
      draftCount: Number(sr?.draft_count || 0),
      activeCount: Number(sr?.active_count || 0),
      paidCount: Number(sr?.paid_count || 0),
      openCount: Number(sr?.open_count || 0),
      totalSales: round2(Number(sr?.total_sales || 0)),
      totalTax: round2(Number(sr?.total_tax || 0)),
      totalPaid: round2(Number(sr?.total_paid || 0)),
      totalOutstanding: round2(Number(sr?.total_outstanding || 0)),
      overdueAmount: round2(Number(sr?.overdue_amount || 0)),
    };

    const baseSelect = `
      SELECT inv.*,
             row_to_json(p.*) AS party,
             COALESCE(
               (SELECT json_agg(ii.* ORDER BY ii.created_at ASC)
                FROM public.invoice_items ii
                WHERE ii.invoice_id = inv.id),
               '[]'::json
             ) AS items
      FROM public.invoices inv
      LEFT JOIN public.parties p ON p.id = inv.party_id
      WHERE ${whereSql}
      ORDER BY ${sortBy} ${sortDir}, inv.id ASC
    `;

    if (!pageParam) {
      const res = await query<Invoice>(baseSelect, params);
      return NextResponse.json({
        invoices: res.rows.map(normalizeInvoiceStatus),
        total,
        summary,
      });
    }

    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam || 8) || 8));
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const parsedPage = Math.floor(Number(pageParam) || 1);
    const page = Math.min(totalPages, Math.max(1, parsedPage));
    const offset = (page - 1) * pageSize;

    const pagedRes = await query<Invoice>(
      `${baseSelect} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({
      invoices: pagedRes.rows.map(normalizeInvoiceStatus),
      total,
      page,
      pageSize,
      totalPages,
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
    const rl = await checkRateLimit(`invoices-write:${session.companyId}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (!rl.allowed) {
      return rateLimitErrorResponse(rl);
    }
    const body = (await request.json().catch(() => ({}))) as SaveInvoiceInput;

    const invoiceId = await withTransaction(async (client) => {
      try {
        return await saveInvoiceTransaction(client, session.companyId!, session.userId, body);
      } catch (err: unknown) {
        const pgErr = err as { code?: string };
        if (pgErr?.code === '23505') {
          throw new HttpError(409, `Invoice number "${body.invoice_number}" already exists.`);
        }
        throw err;
      }
    });

    return NextResponse.json({ id: invoiceId }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
