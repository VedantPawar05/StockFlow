import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, requireAuth } from '@/lib/server/auth';
import { formatCurrency } from '@/lib/gst';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim();
    if (!q) {
      return NextResponse.json({ results: [] });
    }

    const pattern = `%${q}%`;
    const [itemsRes, partiesRes, invoicesRes] = await Promise.all([
      query<{ id: string; name: string; sku: string; current_stock_qty: number; unit_of_measure: string }>(
        `SELECT id, name, sku, current_stock_qty, unit_of_measure
         FROM public.items
         WHERE company_id = $1 AND (name ILIKE $2 OR sku ILIKE $2 OR COALESCE(hsn_code, '') ILIKE $2)
         ORDER BY name ASC
         LIMIT 4`,
        [session.companyId, pattern]
      ),
      query<{ id: string; name: string; type: string; gstin: string | null; state: string }>(
        `SELECT id, name, type, gstin, state
         FROM public.parties
         WHERE company_id = $1 AND (name ILIKE $2 OR COALESCE(gstin, '') ILIKE $2 OR COALESCE(phone, '') ILIKE $2)
         ORDER BY name ASC
         LIMIT 4`,
        [session.companyId, pattern]
      ),
      query<{ id: string; invoice_number: string; grand_total: number; party_name: string | null }>(
        `SELECT inv.id, inv.invoice_number, inv.grand_total, p.name AS party_name
         FROM public.invoices inv
         LEFT JOIN public.parties p ON p.id = inv.party_id
         WHERE inv.company_id = $1 AND (inv.invoice_number ILIKE $2 OR COALESCE(p.name, '') ILIKE $2)
         ORDER BY inv.created_at DESC
         LIMIT 4`,
        [session.companyId, pattern]
      ),
    ]);

    const results = [
      ...itemsRes.rows.map((i) => ({
        id: `item-${i.id}`,
        label: i.name,
        sub: `${i.sku} · Stock: ${i.current_stock_qty} ${i.unit_of_measure}`,
        href: `/items?q=${encodeURIComponent(i.sku)}`,
        badge: 'SKU',
      })),
      ...partiesRes.rows.map((p) => ({
        id: `party-${p.id}`,
        label: p.name,
        sub: `${p.type.toUpperCase()} · ${p.gstin || p.state}`,
        href: `/parties/${p.id}/ledger`,
        badge: 'PARTY',
      })),
      ...invoicesRes.rows.map((inv) => ({
        id: `inv-${inv.id}`,
        label: inv.invoice_number,
        sub: `${inv.party_name || 'Customer'} · ${formatCurrency(inv.grand_total)}`,
        href: `/invoices/${inv.id}`,
        badge: 'INV',
      })),
    ];

    return NextResponse.json({ results });
  } catch (err) {
    return handleApiError(err);
  }
}
