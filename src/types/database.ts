export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface CompanySettings {
  id: string;
  business_id?: string | null;
  company_name: string;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state: string;
  pincode?: string | null;
  invoice_prefix?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Item {
  id: string;
  business_id?: string | null;
  name: string;
  sku: string;
  category: string;
  unit_of_measure: string;
  hsn_code?: string | null;
  selling_price: number;
  cost_price: number;
  current_stock_qty: number;
  reorder_threshold: number;
  created_at?: string;
  updated_at?: string;
}

export type StockMovementType = 'in' | 'out';
export type StockReferenceType = 'purchase_receipt' | 'manual_adjustment' | 'invoice';

export interface StockMovement {
  id: string;
  business_id?: string | null;
  item_id: string;
  type: StockMovementType;
  quantity: number;
  reference_type: StockReferenceType;
  reference_id?: string | null;
  note?: string | null;
  created_at?: string;
  item?: Item;
}

export type PartyType = 'customer' | 'supplier' | 'both';

export interface Party {
  id: string;
  business_id?: string | null;
  type: PartyType;
  name: string;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state: string;
  pincode?: string | null;
  opening_balance: number;
  created_at?: string;
  updated_at?: string;
}

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid';

export interface InvoiceLineItem {
  id?: string;
  invoice_id?: string;
  item_id: string;
  item_name: string;
  hsn_code?: string;
  unit: string;
  quantity: number;
  rate: number;
  gst_rate: number; // e.g. 18
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  created_at?: string;
}

export interface Invoice {
  id: string;
  business_id?: string | null;
  invoice_number: string;
  party_id: string;
  party?: Party;
  invoice_date: string;
  due_date?: string | null;
  place_of_supply: string;
  is_interstate: boolean;
  subtotal: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_tax: number;
  grand_total: number;
  paid_amount: number;
  status: InvoiceStatus;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
  items?: InvoiceLineItem[];
}

export type PaymentMode = 'cash' | 'bank_transfer' | 'upi' | 'cheque';

export interface Payment {
  id: string;
  business_id?: string | null;
  invoice_id: string;
  party_id: string;
  payment_date: string;
  amount: number;
  payment_mode: PaymentMode;
  reference_no?: string | null;
  notes?: string | null;
  created_at?: string;
  invoice?: Invoice;
  party?: Party;
}

export interface LedgerEntry {
  id: string;
  date: string;
  type: 'opening' | 'invoice' | 'payment';
  reference: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}
