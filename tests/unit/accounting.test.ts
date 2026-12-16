import { describe, expect, it } from 'vitest';
import {
  buildPartyLedger,
  computePartyBalances,
  formatLocalDate,
  getTodayIso,
  normalizeInvoiceStatus,
} from '@/lib/server/accounting';
import { Invoice, Party, Payment, StockMovement } from '@/types/database';

function makeParty(overrides: Partial<Party> = {}): Party {
  return {
    id: 'p1',
    company_id: 'c1',
    type: 'customer',
    name: 'Apex Traders',
    contact_person: null,
    phone: null,
    email: null,
    gstin: null,
    state: 'Maharashtra',
    address: null,
    city: null,
    pincode: null,
    opening_balance: 0,
    opening_balance_type: 'receivable',
    is_active: true,
    created_at: '2026-04-01T00:00:00.000Z',
    updated_at: '2026-04-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv1',
    company_id: 'c1',
    party_id: 'p1',
    invoice_number: 'INV-0001',
    invoice_date: '2026-04-10',
    due_date: '2026-05-10',
    payment_terms: 'Net 30 Days',
    place_of_supply: 'Maharashtra',
    is_interstate: false,
    subtotal: 1000,
    discount_total: 0,
    cgst_amount: 90,
    sgst_amount: 90,
    igst_amount: 0,
    total_tax: 180,
    round_off: 0,
    grand_total: 1180,
    paid_amount: 0,
    status: 'unpaid',
    stock_deducted: true,
    notes: null,
    terms: null,
    cancel_reason: null,
    created_at: '2026-04-10T10:00:00.000Z',
    updated_at: '2026-04-10T10:00:00.000Z',
    ...overrides,
  };
}

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay1',
    company_id: 'c1',
    transaction_number: 'TXN-001',
    payment_type: 'received',
    party_id: 'p1',
    invoice_id: 'inv1',
    payment_date: '2026-04-15',
    amount: 500,
    payment_mode: 'upi',
    status: 'completed',
    reference_no: 'UTR123',
    notes: null,
    created_at: '2026-04-15T10:00:00.000Z',
    updated_at: '2026-04-15T10:00:00.000Z',
    ...overrides,
  };
}

describe('Accounting, Balances, Ledger & Dates', () => {
  it('formats local dates without UTC drift', () => {
    const dt = new Date(2026, 3, 5); // April 5, 2026 local
    expect(formatLocalDate(dt)).toBe('2026-04-05');
    expect(getTodayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('marks unpaid/partial invoices past due_date as overdue without altering draft/paid/cancelled', () => {
    expect(normalizeInvoiceStatus(makeInvoice({ status: 'unpaid', due_date: '2020-01-01' })).status).toBe('overdue');
    expect(normalizeInvoiceStatus(makeInvoice({ status: 'partial', due_date: '2020-01-01' })).status).toBe('overdue');
    expect(normalizeInvoiceStatus(makeInvoice({ status: 'paid', due_date: '2020-01-01' })).status).toBe('paid');
    expect(normalizeInvoiceStatus(makeInvoice({ status: 'draft', due_date: '2020-01-01' })).status).toBe('draft');
    expect(normalizeInvoiceStatus(makeInvoice({ status: 'cancelled', due_date: '2020-01-01' })).status).toBe('cancelled');
  });

  it('excludes draft/cancelled invoices and pending/reversed/failed payments from party balances', () => {
    const party = makeParty({ opening_balance: 1000, opening_balance_type: 'receivable' });
    const invoices = [
      makeInvoice({ id: 'i1', grand_total: 1180, status: 'unpaid' }),
      makeInvoice({ id: 'i2', grand_total: 5000, status: 'draft' }),
      makeInvoice({ id: 'i3', grand_total: 2000, status: 'cancelled' }),
    ];
    const payments = [
      makePayment({ id: 'pm1', amount: 500, status: 'completed', payment_type: 'received' }),
      makePayment({ id: 'pm2', amount: 300, status: 'pending', payment_type: 'received' }),
      makePayment({ id: 'pm3', amount: 400, status: 'reversed', payment_type: 'received' }),
    ];

    const [res] = computePartyBalances([party], invoices, payments, []);
    // 1000 opening + 1180 invoice - 500 completed payment = 1680 receivable
    expect(res.outstanding_balance).toBe(1680);
    expect(res.balance_direction).toBe('receivable');
  });

  it('accounts for supplier GRN stock receipts and payouts accurately', () => {
    const supplier = makeParty({
      id: 'sup1',
      type: 'supplier',
      opening_balance: 500,
      opening_balance_type: 'payable',
    });
    const grns: StockMovement[] = [
      {
        id: 'm1',
        company_id: 'c1',
        item_id: 'item1',
        type: 'in',
        quantity: 10,
        reference_type: 'purchase_receipt',
        party_id: 'sup1',
        unit_cost: 200,
        reference_no: 'GRN-1',
        warehouse_shed: 'Main',
        note: null,
        created_at: '2026-04-08T10:00:00.000Z',
      },
    ];
    const payouts = [
      makePayment({
        id: 'pm-out',
        party_id: 'sup1',
        payment_type: 'paid',
        amount: 1200,
        status: 'completed',
      }),
    ];

    const [res] = computePartyBalances([supplier], [], payouts, grns);
    // -500 opening - (10*200=2000) GRN + 1200 paid = -1300 (1300 payable)
    expect(res.outstanding_balance).toBe(1300);
    expect(res.balance_direction).toBe('payable');

    const ledger = buildPartyLedger(supplier, [], payouts, grns);
    expect(ledger.entries[0].type).toBe('opening');
    expect(ledger.currentBalance).toBe(-1300);
  });

  it('keeps opening balance first even when party was created after backdated transaction dates', () => {
    const lateCreatedParty = makeParty({
      opening_balance: 500,
      opening_balance_type: 'receivable',
      created_at: '2026-05-01T00:00:00.000Z',
    });
    const earlierInv = makeInvoice({ invoice_date: '2026-04-02', grand_total: 1000 });
    const ledger = buildPartyLedger(lateCreatedParty, [earlierInv], [], []);
    expect(ledger.entries[0].type).toBe('opening');
    expect(ledger.entries[1].type).toBe('invoice');
    expect(ledger.currentBalance).toBe(1500);
  });
});
