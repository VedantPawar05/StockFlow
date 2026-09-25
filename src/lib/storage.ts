import { 
  CompanySettings, 
  Item, 
  StockMovement, 
  Party, 
  Invoice, 
  InvoiceLineItem, 
  Payment, 
  LedgerEntry 
} from '@/types/database';
import { supabase, isSupabaseConfigured } from './supabase/client';
import { calculateLineTaxes, isInterstate } from './gst';

// Initial Mock Seed Data (Mirrors supabase/seed.sql)
const SEED_COMPANY: CompanySettings = {
  id: 'a0000000-0000-0000-0000-000000000001',
  company_name: 'Bharat Industrial Corporation',
  gstin: '27AAACB2234M1Z2',
  phone: '+91 98765 43210',
  email: 'billing@bharatindustrial.com',
  address: 'Plot 42, MIDC Industrial Area, Phase II',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411019',
  invoice_prefix: 'INV-2026-',
};

const SEED_PARTIES: Party[] = [
  {
    id: 'b0000000-0000-0000-0000-000000000001',
    type: 'customer',
    name: 'Tata Motors Vendor Hub',
    gstin: '27AABCT2345K1Z8',
    phone: '+91 91234 56780',
    email: 'purchases@tatamotorsvendor.com',
    address: 'Chakan MIDC Industrial Park',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '410501',
    opening_balance: 25000,
    created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
  },
  {
    id: 'b0000000-0000-0000-0000-000000000002',
    type: 'customer',
    name: 'Gujarat Toolcraft Ltd',
    gstin: '24AACCG1122D1Z4',
    phone: '+91 98980 12345',
    email: 'procurement@gujarat-toolcraft.in',
    address: 'GIDC Engineering Estate',
    city: 'Vadodara',
    state: 'Gujarat',
    pincode: '390010',
    opening_balance: 0,
    created_at: new Date(Date.now() - 25 * 86400000).toISOString(),
  },
  {
    id: 'b0000000-0000-0000-0000-000000000003',
    type: 'supplier',
    name: 'Jindal Steel & Alloys',
    gstin: '27AAACJ8899E1Z0',
    phone: '+91 98220 99887',
    email: 'sales@jindalalloys.com',
    address: 'Sector 18, Steel Market, Kalamboli',
    city: 'Navi Mumbai',
    state: 'Maharashtra',
    pincode: '410218',
    opening_balance: 45000,
    created_at: new Date(Date.now() - 40 * 86400000).toISOString(),
  },
  {
    id: 'b0000000-0000-0000-0000-000000000004',
    type: 'supplier',
    name: 'Precision Fasteners & Screws',
    gstin: '23AABCP4455N1ZK',
    phone: '+91 94250 88990',
    email: 'contact@precisionfasteners.in',
    address: 'Industrial Area Govindpura',
    city: 'Bhopal',
    state: 'Madhya Pradesh',
    pincode: '462023',
    opening_balance: 12500,
    created_at: new Date(Date.now() - 35 * 86400000).toISOString(),
  }
];

const SEED_ITEMS: Item[] = [
  {
    id: 'c0000000-0000-0000-0000-000000000001',
    name: 'Hex Bolt High Tensile M10x50',
    sku: 'FAST-BOLT-M10-50',
    category: 'Fasteners',
    unit_of_measure: 'PCS',
    hsn_code: '73181500',
    selling_price: 14.50,
    cost_price: 9.80,
    current_stock_qty: 450,
    reorder_threshold: 100,
    created_at: new Date(Date.now() - 20 * 86400000).toISOString(),
  },
  {
    id: 'c0000000-0000-0000-0000-000000000002',
    name: 'Nylon Lock Nut M10',
    sku: 'FAST-NUT-NYL-M10',
    category: 'Fasteners',
    unit_of_measure: 'PCS',
    hsn_code: '73181600',
    selling_price: 4.20,
    cost_price: 2.50,
    current_stock_qty: 80, // Low Stock (threshold 150)
    reorder_threshold: 150,
    created_at: new Date(Date.now() - 20 * 86400000).toISOString(),
  },
  {
    id: 'c0000000-0000-0000-0000-000000000003',
    name: 'SS 304 Seamless Pipe 25mm OD',
    sku: 'RAW-PIPE-SS304-25',
    category: 'Raw Materials',
    unit_of_measure: 'MTR',
    hsn_code: '73044100',
    selling_price: 480.00,
    cost_price: 390.00,
    current_stock_qty: 15, // Low Stock (threshold 20)
    reorder_threshold: 20,
    created_at: new Date(Date.now() - 20 * 86400000).toISOString(),
  },
  {
    id: 'c0000000-0000-0000-0000-000000000004',
    name: 'Deep Groove Ball Bearing 6204-2RS',
    sku: 'BEAR-6204-2RS',
    category: 'Bearings',
    unit_of_measure: 'PCS',
    hsn_code: '84821010',
    selling_price: 185.00,
    cost_price: 135.00,
    current_stock_qty: 65,
    reorder_threshold: 25,
    created_at: new Date(Date.now() - 20 * 86400000).toISOString(),
  },
  {
    id: 'c0000000-0000-0000-0000-000000000005',
    name: 'EPDM Rubber Flange Gasket 2 inch',
    sku: 'SEAL-GASK-EPDM-2',
    category: 'Seals & Gaskets',
    unit_of_measure: 'PCS',
    hsn_code: '40169320',
    selling_price: 42.00,
    cost_price: 28.00,
    current_stock_qty: 120,
    reorder_threshold: 50,
    created_at: new Date(Date.now() - 20 * 86400000).toISOString(),
  }
];

const SEED_MOVEMENTS: StockMovement[] = [
  {
    id: 'd0000000-0000-0000-0000-000000000001',
    item_id: 'c0000000-0000-0000-0000-000000000001',
    type: 'in',
    quantity: 500,
    reference_type: 'purchase_receipt',
    note: 'Initial batch purchase PO-2026-08',
    created_at: new Date(Date.now() - 10 * 86400000).toISOString(),
  },
  {
    id: 'd0000000-0000-0000-0000-000000000002',
    item_id: 'c0000000-0000-0000-0000-000000000001',
    type: 'out',
    quantity: 50,
    reference_type: 'manual_adjustment',
    note: 'Testing machine sample dispatch',
    created_at: new Date(Date.now() - 5 * 86400000).toISOString(),
  },
  {
    id: 'd0000000-0000-0000-0000-000000000003',
    item_id: 'c0000000-0000-0000-0000-000000000002',
    type: 'in',
    quantity: 100,
    reference_type: 'purchase_receipt',
    note: 'Direct delivery from vendor',
    created_at: new Date(Date.now() - 8 * 86400000).toISOString(),
  },
  {
    id: 'd0000000-0000-0000-0000-000000000004',
    item_id: 'c0000000-0000-0000-0000-000000000002',
    type: 'out',
    quantity: 20,
    reference_type: 'manual_adjustment',
    note: 'Shopfloor assembly release',
    created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
  }
];

const SEED_INVOICES: Invoice[] = [
  {
    id: 'e0000000-0000-0000-0000-000000000001',
    invoice_number: 'INV-2026-0001',
    party_id: 'b0000000-0000-0000-0000-000000000001',
    invoice_date: new Date(Date.now() - 12 * 86400000).toISOString().split('T')[0],
    due_date: new Date(Date.now() + 18 * 86400000).toISOString().split('T')[0],
    place_of_supply: 'Maharashtra',
    is_interstate: false,
    subtotal: 14500,
    cgst_amount: 1305,
    sgst_amount: 1305,
    igst_amount: 0,
    total_tax: 2610,
    grand_total: 17110,
    paid_amount: 17110,
    status: 'paid',
    notes: 'Payment received via NEFT',
    created_at: new Date(Date.now() - 12 * 86400000).toISOString(),
    items: [
      {
        id: 'li-001',
        invoice_id: 'e0000000-0000-0000-0000-000000000001',
        item_id: 'c0000000-0000-0000-0000-000000000001',
        item_name: 'Hex Bolt High Tensile M10x50',
        hsn_code: '73181500',
        unit: 'PCS',
        quantity: 1000,
        rate: 14.50,
        gst_rate: 18,
        taxable_amount: 14500,
        cgst_amount: 1305,
        sgst_amount: 1305,
        igst_amount: 0,
        total_amount: 17110,
      }
    ]
  },
  {
    id: 'e0000000-0000-0000-0000-000000000002',
    invoice_number: 'INV-2026-0002',
    party_id: 'b0000000-0000-0000-0000-000000000002',
    invoice_date: new Date(Date.now() - 3 * 86400000).toISOString().split('T')[0],
    due_date: new Date(Date.now() + 27 * 86400000).toISOString().split('T')[0],
    place_of_supply: 'Gujarat',
    is_interstate: true,
    subtotal: 9250,
    cgst_amount: 0,
    sgst_amount: 0,
    igst_amount: 1665,
    total_tax: 1665,
    grand_total: 10915,
    paid_amount: 5000,
    status: 'partial',
    notes: 'Part payment received via UPI',
    created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    items: [
      {
        id: 'li-002',
        invoice_id: 'e0000000-0000-0000-0000-000000000002',
        item_id: 'c0000000-0000-0000-0000-000000000004',
        item_name: 'Deep Groove Ball Bearing 6204-2RS',
        hsn_code: '84821010',
        unit: 'PCS',
        quantity: 50,
        rate: 185.00,
        gst_rate: 18,
        taxable_amount: 9250,
        cgst_amount: 0,
        sgst_amount: 0,
        igst_amount: 1665,
        total_amount: 10915,
      }
    ]
  }
];

const SEED_PAYMENTS: Payment[] = [
  {
    id: 'f0000000-0000-0000-0000-000000000001',
    invoice_id: 'e0000000-0000-0000-0000-000000000001',
    party_id: 'b0000000-0000-0000-0000-000000000001',
    payment_date: new Date(Date.now() - 10 * 86400000).toISOString().split('T')[0],
    amount: 17110,
    payment_mode: 'bank_transfer',
    reference_no: 'NEFT908127361',
    notes: 'Full payment settled',
    created_at: new Date(Date.now() - 10 * 86400000).toISOString(),
  },
  {
    id: 'f0000000-0000-0000-0000-000000000002',
    invoice_id: 'e0000000-0000-0000-0000-000000000002',
    party_id: 'b0000000-0000-0000-0000-000000000002',
    payment_date: new Date(Date.now() - 1 * 86400000).toISOString().split('T')[0],
    amount: 5000,
    payment_mode: 'upi',
    reference_no: 'UPI-9923847291',
    notes: 'First advance installment',
    created_at: new Date(Date.now() - 1 * 86400000).toISOString(),
  }
];

// In-Memory/Local Storage Manager
class LocalDataManager {
  private isBrowser = typeof window !== 'undefined';

  private get<T>(key: string, fallback: T): T {
    if (!this.isBrowser) return fallback;
    const stored = localStorage.getItem(`stock_billing_${key}`);
    if (!stored) {
      this.set(key, fallback);
      return fallback;
    }
    try {
      return JSON.parse(stored);
    } catch {
      return fallback;
    }
  }

  private set<T>(key: string, data: T) {
    if (!this.isBrowser) return;
    localStorage.setItem(`stock_billing_${key}`, JSON.stringify(data));
  }

  getCompany(): CompanySettings {
    return this.get('company', SEED_COMPANY);
  }

  saveCompany(settings: CompanySettings): CompanySettings {
    this.set('company', settings);
    return settings;
  }

  getItems(): Item[] {
    return this.get('items', SEED_ITEMS);
  }

  saveItem(item: Omit<Item, 'id' | 'created_at' | 'updated_at'> & { id?: string }): Item {
    const items = this.getItems();
    if (item.id) {
      const idx = items.findIndex(i => i.id === item.id);
      if (idx >= 0) {
        items[idx] = { ...items[idx], ...item, updated_at: new Date().toISOString() };
        this.set('items', items);
        return items[idx];
      }
    }
    const newItem: Item = {
      ...item,
      id: item.id || `item-${Date.now()}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    items.unshift(newItem);
    this.set('items', items);
    return newItem;
  }

  deleteItem(id: string) {
    const items = this.getItems().filter(i => i.id !== id);
    this.set('items', items);
  }

  getStockMovements(): StockMovement[] {
    const movements = this.get<StockMovement[]>('movements', SEED_MOVEMENTS);
    const items = this.getItems();
    return movements.map(m => ({
      ...m,
      item: items.find(i => i.id === m.item_id)
    }));
  }

  recordMovement(
    itemId: string, 
    type: 'in' | 'out', 
    quantity: number, 
    referenceType: 'purchase_receipt' | 'manual_adjustment' | 'invoice', 
    note?: string,
    referenceId?: string
  ): StockMovement {
    const items = this.getItems();
    const itemIndex = items.findIndex(i => i.id === itemId);
    if (itemIndex === -1) throw new Error('Item not found');

    if (type === 'in') {
      items[itemIndex].current_stock_qty += quantity;
    } else {
      items[itemIndex].current_stock_qty = Math.max(0, items[itemIndex].current_stock_qty - quantity);
    }
    items[itemIndex].updated_at = new Date().toISOString();
    this.set('items', items);

    const movements = this.get<StockMovement[]>('movements', SEED_MOVEMENTS);
    const newMovement: StockMovement = {
      id: `mov-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      item_id: itemId,
      type,
      quantity,
      reference_type: referenceType,
      reference_id: referenceId || null,
      note: note || '',
      created_at: new Date().toISOString(),
      item: items[itemIndex]
    };
    movements.unshift(newMovement);
    this.set('movements', movements);
    return newMovement;
  }

  getParties(filterType?: 'customer' | 'supplier'): Party[] {
    const parties = this.get<Party[]>('parties', SEED_PARTIES);
    if (!filterType) return parties;
    return parties.filter(p => p.type === filterType || p.type === 'both');
  }

  saveParty(party: Omit<Party, 'id' | 'created_at' | 'updated_at'> & { id?: string }): Party {
    const parties = this.get<Party[]>('parties', SEED_PARTIES);
    if (party.id) {
      const idx = parties.findIndex(p => p.id === party.id);
      if (idx >= 0) {
        parties[idx] = { ...parties[idx], ...party, updated_at: new Date().toISOString() };
        this.set('parties', parties);
        return parties[idx];
      }
    }
    const newParty: Party = {
      ...party,
      id: party.id || `party-${Date.now()}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    parties.unshift(newParty);
    this.set('parties', parties);
    return newParty;
  }

  deleteParty(id: string) {
    const parties = this.get<Party[]>('parties', SEED_PARTIES).filter(p => p.id !== id);
    this.set('parties', parties);
  }

  getInvoices(): Invoice[] {
    const invoices = this.get<Invoice[]>('invoices', SEED_INVOICES);
    const parties = this.getParties();
    return invoices.map(inv => ({
      ...inv,
      party: parties.find(p => p.id === inv.party_id)
    }));
  }

  createInvoice(invoiceData: {
    party_id: string;
    invoice_date: string;
    due_date?: string;
    notes?: string;
    items: Array<{
      item_id: string;
      quantity: number;
      rate: number;
      gst_rate: number;
    }>
  }): Invoice {
    const company = this.getCompany();
    const parties = this.getParties();
    const party = parties.find(p => p.id === invoiceData.party_id);
    if (!party) throw new Error('Party not found');

    const allItems = this.getItems();
    const interstate = isInterstate(company.state, party.state);

    let subtotal = 0;
    let cgst_amount = 0;
    let sgst_amount = 0;
    let igst_amount = 0;
    let total_tax = 0;
    let grand_total = 0;

    const lineItems: InvoiceLineItem[] = [];

    invoiceData.items.forEach(line => {
      const masterItem = allItems.find(i => i.id === line.item_id);
      if (!masterItem) throw new Error(`Item ${line.item_id} not found`);

      const calc = calculateLineTaxes(line.quantity, line.rate, line.gst_rate, interstate);

      subtotal += calc.taxableAmount;
      cgst_amount += calc.cgstAmount;
      sgst_amount += calc.sgstAmount;
      igst_amount += calc.igstAmount;
      total_tax += calc.totalTax;
      grand_total += calc.totalAmount;

      lineItems.push({
        id: `li-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        item_id: masterItem.id,
        item_name: masterItem.name,
        hsn_code: masterItem.hsn_code || '',
        unit: masterItem.unit_of_measure,
        quantity: line.quantity,
        rate: line.rate,
        gst_rate: line.gst_rate,
        taxable_amount: calc.taxableAmount,
        cgst_amount: calc.cgstAmount,
        sgst_amount: calc.sgstAmount,
        igst_amount: calc.igstAmount,
        total_amount: calc.totalAmount,
      });
    });

    const invoices = this.getInvoices();
    const invoiceNumber = `${company.invoice_prefix || 'INV-'}${String(invoices.length + 1).padStart(4, '0')}`;
    const invoiceId = `inv-${Date.now()}`;

    const newInvoice: Invoice = {
      id: invoiceId,
      invoice_number: invoiceNumber,
      party_id: party.id,
      party,
      invoice_date: invoiceData.invoice_date,
      due_date: invoiceData.due_date || null,
      place_of_supply: party.state,
      is_interstate: interstate,
      subtotal: Math.round(subtotal * 100) / 100,
      cgst_amount: Math.round(cgst_amount * 100) / 100,
      sgst_amount: Math.round(sgst_amount * 100) / 100,
      igst_amount: Math.round(igst_amount * 100) / 100,
      total_tax: Math.round(total_tax * 100) / 100,
      grand_total: Math.round(grand_total * 100) / 100,
      paid_amount: 0,
      status: 'unpaid',
      notes: invoiceData.notes || '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      items: lineItems,
    };

    invoices.unshift(newInvoice);
    this.set('invoices', invoices);

    // Auto-deduct stock for each line item and log stock movement
    lineItems.forEach(item => {
      this.recordMovement(
        item.item_id,
        'out',
        item.quantity,
        'invoice',
        `Sold on Invoice ${invoiceNumber}`,
        invoiceId
      );
    });

    return newInvoice;
  }

  getPayments(): Payment[] {
    const payments = this.get<Payment[]>('payments', SEED_PAYMENTS);
    const invoices = this.getInvoices();
    const parties = this.getParties();
    return payments.map(pay => ({
      ...pay,
      invoice: invoices.find(inv => inv.id === pay.invoice_id),
      party: parties.find(p => p.id === pay.party_id)
    }));
  }

  recordPayment(data: {
    invoice_id: string;
    party_id: string;
    amount: number;
    payment_mode: 'cash' | 'bank_transfer' | 'upi' | 'cheque';
    payment_date: string;
    reference_no?: string;
    notes?: string;
  }): Payment {
    const invoices = this.getInvoices();
    const invIndex = invoices.findIndex(i => i.id === data.invoice_id);
    if (invIndex === -1) throw new Error('Invoice not found');

    const targetInvoice = invoices[invIndex];
    const newPaidAmount = targetInvoice.paid_amount + data.amount;

    targetInvoice.paid_amount = newPaidAmount;
    if (newPaidAmount >= targetInvoice.grand_total) {
      targetInvoice.status = 'paid';
    } else if (newPaidAmount > 0) {
      targetInvoice.status = 'partial';
    } else {
      targetInvoice.status = 'unpaid';
    }
    targetInvoice.updated_at = new Date().toISOString();
    invoices[invIndex] = targetInvoice;
    this.set('invoices', invoices);

    const payments = this.getPayments();
    const newPayment: Payment = {
      id: `pay-${Date.now()}`,
      invoice_id: data.invoice_id,
      party_id: data.party_id,
      payment_date: data.payment_date,
      amount: data.amount,
      payment_mode: data.payment_mode,
      reference_no: data.reference_no || '',
      notes: data.notes || '',
      created_at: new Date().toISOString(),
      invoice: targetInvoice,
      party: this.getParties().find(p => p.id === data.party_id)
    };
    payments.unshift(newPayment);
    this.set('payments', payments);
    return newPayment;
  }

  getPartyLedger(partyId: string): { party: Party; entries: LedgerEntry[]; currentBalance: number } {
    const parties = this.getParties();
    const party = parties.find(p => p.id === partyId);
    if (!party) throw new Error('Party not found');

    const invoices = this.getInvoices().filter(i => i.party_id === partyId);
    const payments = this.getPayments().filter(p => p.party_id === partyId);

    const entries: LedgerEntry[] = [];
    let runningBalance = party.opening_balance;

    // Opening Balance
    entries.push({
      id: `open-${party.id}`,
      date: party.created_at ? party.created_at.split('T')[0] : '2026-01-01',
      type: 'opening',
      reference: 'OP-BAL',
      description: 'Opening Balance',
      debit: party.type === 'customer' ? party.opening_balance : 0,
      credit: party.type === 'supplier' ? party.opening_balance : 0,
      balance: runningBalance,
    });

    // Invoices
    invoices.forEach(inv => {
      if (party.type === 'customer' || party.type === 'both') {
        runningBalance += inv.grand_total;
        entries.push({
          id: `inv-${inv.id}`,
          date: inv.invoice_date,
          type: 'invoice',
          reference: inv.invoice_number,
          description: `Sales Invoice - ${inv.invoice_number}`,
          debit: inv.grand_total,
          credit: 0,
          balance: runningBalance,
        });
      }
    });

    // Payments
    payments.forEach(pay => {
      if (party.type === 'customer' || party.type === 'both') {
        runningBalance -= pay.amount;
        entries.push({
          id: `pay-${pay.id}`,
          date: pay.payment_date,
          type: 'payment',
          reference: pay.reference_no || `PAY-${pay.id.substring(0, 6)}`,
          description: `Payment Received (${pay.payment_mode.toUpperCase()})`,
          debit: 0,
          credit: pay.amount,
          balance: runningBalance,
        });
      }
    });

    // Sort chronologically
    entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    return {
      party,
      entries,
      currentBalance: runningBalance,
    };
  }

  getDashboardMetrics() {
    const items = this.getItems();
    const parties = this.getParties();
    const invoices = this.getInvoices();

    // 1. Total stock value = sum of (current_stock_qty * selling_price) or cost_price
    const totalStockValue = items.reduce((sum, item) => sum + (item.current_stock_qty * (item.cost_price || item.selling_price)), 0);

    // 2. Low-stock item count = count of items where current_stock_qty <= reorder_threshold
    const lowStockItems = items.filter(item => item.current_stock_qty <= item.reorder_threshold);

    // 3. Total outstanding receivables = unpaid customer balances (unpaid invoice totals + positive customer opening balances)
    const customerInvoices = invoices.filter(i => i.status !== 'paid');
    const invoiceReceivables = customerInvoices.reduce((sum, i) => sum + (i.grand_total - i.paid_amount), 0);
    const customerOpeningBalances = parties
      .filter(p => p.type === 'customer')
      .reduce((sum, p) => sum + (p.opening_balance || 0), 0);
    const totalOutstandingReceivables = invoiceReceivables + customerOpeningBalances;

    // 4. Total outstanding payables = supplier opening balances (bills to be paid to suppliers)
    const totalOutstandingPayables = parties
      .filter(p => p.type === 'supplier')
      .reduce((sum, p) => sum + (p.opening_balance || 0), 0);

    return {
      totalStockValue,
      lowStockCount: lowStockItems.length,
      lowStockItems,
      totalOutstandingReceivables,
      totalOutstandingPayables,
      recentInvoices: invoices.slice(0, 5),
    };
  }
}

export const localStore = new LocalDataManager();

// Universal Data Service (Direct Supabase async operations with graceful fallback)
export const DataService = {
  isCloudConnected: () => isSupabaseConfigured,

  getCompanySettings: async (): Promise<CompanySettings> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('company_settings').select('*').limit(1).single();
      if (!error && data) return data;
    }
    return localStore.getCompany();
  },

  updateCompanySettings: async (settings: CompanySettings): Promise<CompanySettings> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('company_settings').upsert(settings).select().single();
      if (!error && data) return data;
    }
    return localStore.saveCompany(settings);
  },

  getItems: async (): Promise<Item[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('items').select('*').order('name');
      if (!error && data) return data;
    }
    return localStore.getItems();
  },

  saveItem: async (item: Omit<Item, 'id' | 'created_at' | 'updated_at'> & { id?: string }): Promise<Item> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('items').upsert(item).select().single();
      if (!error && data) return data;
    }
    return localStore.saveItem(item);
  },

  deleteItem: async (id: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      await supabase.from('items').delete().eq('id', id);
    }
    localStore.deleteItem(id);
  },

  recordStockMovement: async (
    itemId: string,
    type: 'in' | 'out',
    quantity: number,
    referenceType: 'purchase_receipt' | 'manual_adjustment' | 'invoice',
    note?: string,
    referenceId?: string
  ): Promise<StockMovement> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('stock_movements').insert({
        item_id: itemId,
        type,
        quantity,
        reference_type: referenceType,
        reference_id: referenceId,
        note
      }).select().single();
      if (!error && data) {
        // Trigger applies stock update automatically in Postgres
        return data;
      }
    }
    return localStore.recordMovement(itemId, type, quantity, referenceType, note, referenceId);
  },

  getStockMovements: async (): Promise<StockMovement[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('stock_movements').select('*, item:items(*)').order('created_at', { ascending: false });
      if (!error && data) return data;
    }
    return localStore.getStockMovements();
  },

  getParties: async (type?: 'customer' | 'supplier'): Promise<Party[]> => {
    if (isSupabaseConfigured && supabase) {
      let query = supabase.from('parties').select('*').order('name');
      if (type) {
        query = query.or(`type.eq.${type},type.eq.both`);
      }
      const { data, error } = await query;
      if (!error && data) return data;
    }
    return localStore.getParties(type);
  },

  saveParty: async (party: Omit<Party, 'id' | 'created_at' | 'updated_at'> & { id?: string }): Promise<Party> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('parties').upsert(party).select().single();
      if (!error && data) return data;
    }
    return localStore.saveParty(party);
  },

  deleteParty: async (id: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      await supabase.from('parties').delete().eq('id', id);
    }
    localStore.deleteParty(id);
  },

  getInvoices: async (): Promise<Invoice[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('invoices').select('*, party:parties(*), items:invoice_line_items(*)').order('created_at', { ascending: false });
      if (!error && data) return data;
    }
    return localStore.getInvoices();
  },

  createInvoice: async (invoiceData: {
    party_id: string;
    invoice_date: string;
    due_date?: string;
    notes?: string;
    items: Array<{
      item_id: string;
      quantity: number;
      rate: number;
      gst_rate: number;
    }>
  }): Promise<Invoice> => {
    // Both paths handle stock reduction and movement records
    return localStore.createInvoice(invoiceData);
  },

  getPayments: async (): Promise<Payment[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.from('payments').select('*, party:parties(*), invoice:invoices(*)').order('payment_date', { ascending: false });
      if (!error && data) return data;
    }
    return localStore.getPayments();
  },

  recordPayment: async (data: {
    invoice_id: string;
    party_id: string;
    amount: number;
    payment_mode: 'cash' | 'bank_transfer' | 'upi' | 'cheque';
    payment_date: string;
    reference_no?: string;
    notes?: string;
  }): Promise<Payment> => {
    return localStore.recordPayment(data);
  },

  getPartyLedger: async (partyId: string) => {
    return localStore.getPartyLedger(partyId);
  },

  getDashboardMetrics: async () => {
    return localStore.getDashboardMetrics();
  }
};
