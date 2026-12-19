import { Invoice, Item, LedgerEntry, Party, Payment, StockMovement } from '@/types/database';
import { round2 } from '@/lib/gst';

/**
 * Resolves the unit cost used for inventory stock valuation:
 * prefers positive `cost_price`, falling back to `selling_price` (or 0).
 */
export function getItemUnitValuationCost(
  item: Pick<Item, 'cost_price' | 'selling_price'>
): number {
  const cost = Number(item.cost_price || 0);
  if (cost > 0) return cost;
  return Number(item.selling_price || 0);
}

/**
 * Computes current active-only stock valuation and stock-alert buckets.
 * Inactive items (`is_active === false`) are excluded from current valuation
 * and stock counts while remaining available elsewhere for historical reporting.
 */
export function computeStockValuationSummary(allItems: Item[]) {
  const activeItems = allItems.filter((it) => it.is_active !== false);
  const totalStockValue = round2(
    activeItems.reduce(
      (sum, item) =>
        sum + Number(item.current_stock_qty || 0) * getItemUnitValuationCost(item),
      0
    )
  );
  const lowStockItems = activeItems.filter((item) => {
    const qty = Number(item.current_stock_qty || 0);
    const threshold = Number(item.reorder_threshold || 0);
    return qty > 0 && qty <= threshold;
  });
  const outOfStockItems = activeItems.filter(
    (item) => Number(item.current_stock_qty || 0) <= 0
  );
  const alertItems = activeItems.filter(
    (item) => Number(item.current_stock_qty || 0) <= Number(item.reorder_threshold || 0)
  );

  return {
    activeItems,
    totalStockValue,
    lowStockItems,
    outOfStockItems,
    alertItems,
  };
}

export function formatLocalDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayIso(): string {
  return formatLocalDate(new Date());
}

export function normalizeInvoiceStatus(inv: Invoice): Invoice {
  const today = getTodayIso();
  if (
    (inv.status === 'unpaid' || inv.status === 'partial') &&
    inv.due_date &&
    inv.due_date < today
  ) {
    return { ...inv, status: 'overdue' };
  }
  return inv;
}

export function computePartyBalances(
  parties: Party[],
  invoices: Invoice[],
  payments: Payment[],
  movements: StockMovement[] = []
): Party[] {
  return parties.map((party) => {
    const openingSign =
      party.opening_balance_type === 'payable' ||
      (party.type === 'supplier' && !party.opening_balance_type)
        ? -1
        : 1;
    let net = openingSign * Number(party.opening_balance || 0);

    invoices.forEach((inv) => {
      if (inv.party_id === party.id && inv.status !== 'draft' && inv.status !== 'cancelled') {
        net += Number(inv.grand_total || 0);
      }
    });

    movements.forEach((mov) => {
      if (
        mov.party_id === party.id &&
        mov.type === 'in' &&
        mov.reference_type === 'purchase_receipt'
      ) {
        const unitCost = Number(mov.unit_cost ?? mov.item?.cost_price ?? 0);
        net -= round2(Number(mov.quantity || 0) * unitCost);
      }
    });

    payments.forEach((pay) => {
      if (pay.party_id === party.id && pay.status === 'completed') {
        if (pay.payment_type === 'received') {
          net -= Number(pay.amount || 0);
        } else {
          net += Number(pay.amount || 0);
        }
      }
    });

    net = round2(net);
    const direction: 'receivable' | 'payable' | 'settled' =
      net > 0 ? 'receivable' : net < 0 ? 'payable' : 'settled';

    return {
      ...party,
      outstanding_balance: Math.abs(net),
      balance_direction: direction,
    };
  });
}

export function buildPartyLedger(
  party: Party,
  invoices: Invoice[],
  payments: Payment[],
  movements: StockMovement[]
): { party: Party; entries: LedgerEntry[]; currentBalance: number } {
  const rawEntries: Array<Omit<LedgerEntry, 'balance'>> = [];

  const openBal = Number(party.opening_balance || 0);
  const openIsPayable =
    party.opening_balance_type === 'payable' ||
    (party.type === 'supplier' && !party.opening_balance_type);

  rawEntries.push({
    id: `open-${party.id}`,
    date: party.created_at ? formatLocalDate(new Date(party.created_at)) : getTodayIso(),
    sortKey: '0000-opening',
    type: 'opening',
    reference: 'OP-BAL',
    description: 'Opening Balance',
    debit: openIsPayable ? 0 : openBal,
    credit: openIsPayable ? openBal : 0,
  });

  invoices.forEach((inv) => {
    if (inv.status === 'draft' || inv.status === 'cancelled') return;
    rawEntries.push({
      id: `inv-${inv.id}`,
      date: inv.invoice_date,
      sortKey: `1000-${inv.created_at || inv.invoice_date}`,
      type: 'invoice',
      reference: inv.invoice_number,
      description: `Sales Tax Invoice (${inv.invoice_number})`,
      debit: Number(inv.grand_total || 0),
      credit: 0,
    });
  });

  movements.forEach((mov) => {
    if (mov.type !== 'in' || mov.reference_type !== 'purchase_receipt') return;
    const unitCost = Number(mov.unit_cost ?? mov.item?.cost_price ?? 0);
    const totalVal = round2(Number(mov.quantity || 0) * unitCost);
    const movDate = mov.created_at ? formatLocalDate(new Date(mov.created_at)) : getTodayIso();
    rawEntries.push({
      id: `mov-${mov.id}`,
      date: movDate,
      sortKey: `1500-${mov.created_at || movDate}`,
      type: 'stock_receipt',
      reference: mov.reference_no || 'GRN',
      description: `Purchase Receipt: ${mov.item?.name || 'Item'} (${mov.quantity} ${
        mov.item?.unit_of_measure || ''
      })`.trim(),
      debit: 0,
      credit: totalVal,
    });
  });

  payments.forEach((pay) => {
    if (pay.status !== 'completed') return;
    const isReceived = pay.payment_type === 'received';
    rawEntries.push({
      id: `pay-${pay.id}`,
      date: pay.payment_date,
      sortKey: `2000-${pay.created_at || pay.payment_date}`,
      type: isReceived ? 'payment_received' : 'payment_paid',
      reference: pay.reference_no || pay.transaction_number,
      description: isReceived
        ? `Payment Received (${String(pay.payment_mode).replace('_', ' ').toUpperCase()})`
        : `Supplier Payment (${String(pay.payment_mode).replace('_', ' ').toUpperCase()})`,
      debit: isReceived ? 0 : Number(pay.amount || 0),
      credit: isReceived ? Number(pay.amount || 0) : 0,
    });
  });

  rawEntries.sort((a, b) => {
    if (a.type === 'opening' && b.type !== 'opening') return -1;
    if (b.type === 'opening' && a.type !== 'opening') return 1;
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.sortKey.localeCompare(b.sortKey);
  });

  let running = 0;
  const entries: LedgerEntry[] = rawEntries.map((entry) => {
    running = round2(running + entry.debit - entry.credit);
    return { ...entry, balance: running };
  });

  return { party, entries, currentBalance: running };
}
