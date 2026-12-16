import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, requireAuth } from '@/lib/server/auth';
import { normalizeInvoiceStatus } from '@/lib/server/accounting';
import { Invoice, Item, NotificationItem } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });

    const [storedRes, itemsRes, invRes] = await Promise.all([
      query<NotificationItem>(
        `SELECT * FROM public.notifications
         WHERE company_id = $1 AND (user_id IS NULL OR user_id = $2)
         ORDER BY created_at DESC
         LIMIT 50`,
        [session.companyId, session.userId]
      ),
      query<Item>(
        `SELECT * FROM public.items
         WHERE company_id = $1 AND is_active = true AND current_stock_qty <= reorder_threshold
         ORDER BY current_stock_qty ASC`,
        [session.companyId]
      ),
      query<Invoice>(
        `SELECT inv.*, row_to_json(p.*) AS party
         FROM public.invoices inv
         LEFT JOIN public.parties p ON p.id = inv.party_id
         WHERE inv.company_id = $1 AND inv.status IN ('unpaid', 'partial', 'overdue')`,
        [session.companyId]
      ),
    ]);

    const overdueInvoices = invRes.rows
      .map(normalizeInvoiceStatus)
      .filter((i) => i.status === 'overdue');

    return NextResponse.json({
      notifications: storedRes.rows,
      lowStockItems: itemsRes.rows,
      overdueInvoices,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireAuth(request);
    const body = await request.json().catch(() => ({}));
    const id = body.id ? String(body.id) : null;

    if (id) {
      await query(
        `UPDATE public.notifications SET is_read = true WHERE id = $1 AND company_id = $2`,
        [id, session.companyId]
      );
    } else {
      await query(
        `UPDATE public.notifications SET is_read = true WHERE company_id = $1 AND (user_id IS NULL OR user_id = $2)`,
        [session.companyId, session.userId]
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
