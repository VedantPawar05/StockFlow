import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { handleApiError, requireAuth } from '@/lib/server/auth';
import {
  computePartyBalances,
  formatLocalDate,
  normalizeInvoiceStatus,
} from '@/lib/server/accounting';
import { round2 } from '@/lib/gst';
import {
  Invoice,
  Item,
  Party,
  Payment,
  RecentTransactionRow,
  StockMovement,
} from '@/types/database';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, { skipCsrf: true });

    const [itemsRes, partiesRes, invoicesRes, movementsRes, paymentsRes] = await Promise.all([
      query<Item>(`SELECT * FROM public.items WHERE company_id = $1 ORDER BY created_at DESC`, [
        session.companyId,
      ]),
      query<Party>(`SELECT * FROM public.parties WHERE company_id = $1 ORDER BY name ASC`, [
        session.companyId,
      ]),
      query<Invoice>(
        `SELECT inv.*,
                row_to_json(p.*) AS party,
                COALESCE(
                  (SELECT json_agg(ii.* ORDER BY ii.created_at ASC)
                   FROM public.invoice_items ii
                   WHERE ii.invoice_id = inv.id),
                  '[]'::json
                ) AS items
         FROM public.invoices inv
         LEFT JOIN public.parties p ON p.id = inv.party_id
         WHERE inv.company_id = $1
         ORDER BY inv.created_at DESC`,
        [session.companyId]
      ),
      query<StockMovement>(
        `SELECT sm.*, row_to_json(i.*) AS item, row_to_json(p.*) AS party
         FROM public.stock_movements sm
         LEFT JOIN public.items i ON i.id = sm.item_id
         LEFT JOIN public.parties p ON p.id = sm.party_id
         WHERE sm.company_id = $1
         ORDER BY sm.created_at DESC`,
        [session.companyId]
      ),
      query<Payment>(
        `SELECT pay.*, row_to_json(p.*) AS party, row_to_json(inv.*) AS invoice
         FROM public.payments pay
         LEFT JOIN public.parties p ON p.id = pay.party_id
         LEFT JOIN public.invoices inv ON inv.id = pay.invoice_id
         WHERE pay.company_id = $1
         ORDER BY pay.payment_date DESC, pay.created_at DESC`,
        [session.companyId]
      ),
    ]);

    const items = itemsRes.rows.filter((it) => it.is_active !== false);
    const invoices = invoicesRes.rows.map(normalizeInvoiceStatus);
    const movements = movementsRes.rows;
    const payments = paymentsRes.rows;
    const partiesWithBalances = computePartyBalances(
      partiesRes.rows,
      invoices,
      payments,
      movements
    );

    const totalStockValue = round2(
      items.reduce((sum, i) => sum + i.current_stock_qty * (i.cost_price || i.selling_price), 0)
    );
    const lowStockItems = items.filter(
      (i) => i.current_stock_qty > 0 && i.current_stock_qty <= i.reorder_threshold
    );
    const outOfStockItems = items.filter((i) => i.current_stock_qty <= 0);
    const alertItems = items.filter((i) => i.current_stock_qty <= i.reorder_threshold);

    const issuedInvoices = invoices.filter(
      (i) => i.status !== 'draft' && i.status !== 'cancelled'
    );
    const totalSales = round2(issuedInvoices.reduce((sum, i) => sum + i.grand_total, 0));
    const openCustomerInvoices = issuedInvoices.filter((i) => i.status !== 'paid');
    const overdueReceivables = round2(
      issuedInvoices
        .filter((i) => i.status === 'overdue')
        .reduce((sum, i) => sum + Math.max(0, i.grand_total - i.paid_amount), 0)
    );

    const totalOutstandingReceivables = round2(
      partiesWithBalances
        .filter((p) => p.balance_direction === 'receivable')
        .reduce((sum, p) => sum + (p.outstanding_balance || 0), 0)
    );
    const payableParties = partiesWithBalances.filter((p) => p.balance_direction === 'payable');
    const totalOutstandingPayables = round2(
      payableParties.reduce((sum, p) => sum + (p.outstanding_balance || 0), 0)
    );

    const sevenDaysAgo = Date.now() - 7 * 86400000;
    let stockIn7Days = 0;
    let stockOut7Days = 0;
    movements.forEach((m) => {
      const ts = m.created_at ? new Date(m.created_at).getTime() : 0;
      if (ts >= sevenDaysAgo) {
        if (m.type === 'in') stockIn7Days += m.quantity;
        else stockOut7Days += m.quantity;
      }
    });

    const recentTxns: RecentTransactionRow[] = [
      ...payments.slice(0, 8).map((p) => ({
        id: `pay-${p.id}`,
        date: p.payment_date,
        description: `${p.payment_mode.replace('_', ' ').toUpperCase()} ${
          p.payment_type === 'received' ? 'Settlement' : 'Supplier Payout'
        }${p.invoice ? ` against ${p.invoice.invoice_number}` : ''}`,
        partyOrItem: p.party?.name || '-',
        amount: p.amount,
        kind: (p.payment_type === 'received' ? 'payment_in' : 'payment_out') as
          | 'payment_in'
          | 'payment_out',
      })),
      ...movements
        .filter((m) => m.reference_type === 'purchase_receipt')
        .slice(0, 4)
        .map((m) => ({
          id: `mov-${m.id}`,
          date: m.created_at ? formatLocalDate(new Date(m.created_at)) : '',
          description: `${m.reference_no || 'GRN'}: ${m.item?.name || 'Item'} (+${m.quantity} ${
            m.item?.unit_of_measure || ''
          })`,
          partyOrItem: m.party?.name || m.warehouse_shed || 'Main Warehouse',
          amount: round2(m.quantity * Number(m.unit_cost ?? m.item?.cost_price ?? 0)),
          kind: 'stock_in' as const,
        })),
    ]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);

    return NextResponse.json({
      totalStockValue,
      totalItemsCount: items.length,
      lowStockCount: lowStockItems.length,
      outOfStockCount: outOfStockItems.length,
      lowStockItems: alertItems,
      totalSales,
      issuedInvoiceCount: issuedInvoices.length,
      totalOutstandingReceivables,
      overdueReceivables,
      openCustomerInvoicesCount: openCustomerInvoices.length,
      totalOutstandingPayables,
      suppliersWithPayablesCount: payableParties.length,
      stockIn7Days: round2(stockIn7Days),
      stockOut7Days: round2(stockOut7Days),
      recentInvoices: issuedInvoices.slice(0, 5),
      recentTransactions: recentTxns,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
