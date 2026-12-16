export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = 'owner' | 'admin' | 'accountant' | 'inventory_manager' | 'viewer';

export interface Company {
  id: string;
  name: string;
  business_type: string;
  owner_name?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  city?: string | null;
  state: string;
  pincode?: string | null;
  logo_url?: string | null;
  gst_status: string;
  gstin?: string | null;
  pan?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface UserProfile {
  id: string;
  company_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  created_at?: string;
  updated_at?: string;
}

export interface CompanySettings {
  id: string;
  company_id: string;
  // Convenience merged company display fields for PDF/Header
  company_name?: string;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state: string;
  pincode?: string | null;
  logo_url?: string | null;
  // GST Preferences
  default_gst_rate: number;
  auto_detect_gst: boolean;
  tax_exclusive: boolean;
  round_off_total: boolean;
  // Invoice Preferences
  invoice_prefix: string;
  next_invoice_number: number;
  default_payment_terms: string;
  default_due_days: number;
  invoice_footer_notes?: string | null;
  invoice_terms_conditions?: string | null;
  show_logo: boolean;
  show_signature: boolean;
  // Inventory Preferences
  default_uom: string;
  default_low_stock_threshold: number;
  default_category: string;
  enable_stock_alerts: boolean;
  allow_negative_stock: boolean;
  // Payment Settings
  accepted_payment_methods: string[];
  default_payment_method: PaymentMode;
  payment_instructions?: string | null;
  bank_name?: string | null;
  bank_account_no?: string | null;
  bank_ifsc?: string | null;
  upi_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Category {
  id: string;
  company_id: string;
  name: string;
  description?: string | null;
  created_at?: string;
}

export interface Item {
  id: string;
  company_id: string;
  category_id?: string | null;
  name: string;
  sku: string;
  category: string;
  unit_of_measure: string;
  hsn_code?: string | null;
  gst_rate: number;
  selling_price: number;
  cost_price: number;
  current_stock_qty: number;
  reorder_threshold: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export type StockMovementType = 'in' | 'out';
export type StockReferenceType =
  | 'purchase_receipt'
  | 'manual_adjustment'
  | 'invoice'
  | 'invoice_cancellation'
  | 'opening_stock';

export interface StockMovement {
  id: string;
  company_id: string;
  item_id: string;
  party_id?: string | null;
  type: StockMovementType;
  quantity: number;
  unit_cost?: number | null;
  reference_type: StockReferenceType;
  reference_id?: string | null;
  reference_no?: string | null;
  warehouse_shed?: string | null;
  note?: string | null;
  created_by?: string | null;
  created_at?: string;
  item?: Item;
  party?: Party;
}

export type PartyType = 'customer' | 'supplier' | 'both';

export interface Party {
  id: string;
  company_id: string;
  type: PartyType;
  name: string;
  contact_person?: string | null;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state: string;
  pincode?: string | null;
  opening_balance: number;
  opening_balance_type: 'receivable' | 'payable';
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  // Computed outstanding fields
  outstanding_balance?: number;
  balance_direction?: 'receivable' | 'payable' | 'settled';
}

export type InvoiceStatus = 'draft' | 'unpaid' | 'partial' | 'paid' | 'overdue' | 'cancelled';

export interface InvoiceLineItem {
  id?: string;
  company_id?: string;
  invoice_id?: string;
  item_id: string;
  item_name: string;
  hsn_code?: string | null;
  unit: string;
  quantity: number;
  rate: number;
  discount_pct: number;
  discount_amount: number;
  gst_rate: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  created_at?: string;
}

export interface Invoice {
  id: string;
  company_id: string;
  invoice_number: string;
  party_id: string;
  party?: Party;
  invoice_date: string;
  due_date?: string | null;
  payment_terms?: string | null;
  place_of_supply: string;
  is_interstate: boolean;
  subtotal: number;
  discount_total: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_tax: number;
  round_off: number;
  grand_total: number;
  paid_amount: number;
  status: InvoiceStatus;
  stock_deducted: boolean;
  notes?: string | null;
  terms?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  created_at?: string;
  updated_at?: string;
  items?: InvoiceLineItem[];
}

export type PaymentMode = 'cash' | 'bank_transfer' | 'upi' | 'cheque';
export type PaymentType = 'received' | 'paid';
export type PaymentStatus = 'completed' | 'pending' | 'failed' | 'reversed';

export interface Payment {
  id: string;
  company_id: string;
  transaction_number: string;
  payment_type: PaymentType;
  invoice_id?: string | null;
  party_id: string;
  payment_date: string;
  amount: number;
  payment_mode: PaymentMode;
  status: PaymentStatus;
  reference_no?: string | null;
  notes?: string | null;
  reversed_at?: string | null;
  reversal_reason?: string | null;
  created_at?: string;
  updated_at?: string;
  invoice?: Invoice;
  party?: Party;
}

export interface LedgerEntry {
  id: string;
  date: string;
  sortKey: string;
  type: 'opening' | 'invoice' | 'payment_received' | 'payment_paid' | 'stock_receipt';
  reference: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface WorkspaceContext {
  userId: string;
  userEmail: string;
  emailVerified?: boolean;
  isActive?: boolean;
  csrfToken?: string;
  profile: UserProfile | null;
  company: Company | null;
  settings: CompanySettings | null;
  categories: Category[];
  needsOnboarding: boolean;
}

export interface NotificationItem {
  id: string;
  company_id: string;
  user_id?: string | null;
  type: 'low_stock' | 'overdue_invoice' | 'payment' | 'system';
  title: string;
  message: string;
  entity_type?: string | null;
  entity_id?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface TeamMember {
  id: string;
  company_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  email_verified: boolean;
  last_login_at?: string | null;
  created_at?: string;
}

export interface TeamInvitation {
  id: string;
  company_id: string;
  email: string;
  role: Exclude<UserRole, 'owner'>;
  expires_at: string;
  accepted_at?: string | null;
  revoked_at?: string | null;
  created_at: string;
}

export interface RecentTransactionRow {
  id: string;
  date: string;
  description: string;
  partyOrItem: string;
  amount: number;
  kind: 'payment_in' | 'payment_out' | 'stock_in' | 'stock_out';
}

export interface DashboardMetrics {
  totalStockValue: number;
  totalItemsCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  lowStockItems: Item[];
  totalSales: number;
  issuedInvoiceCount: number;
  totalOutstandingReceivables: number;
  overdueReceivables: number;
  openCustomerInvoicesCount: number;
  totalOutstandingPayables: number;
  suppliersWithPayablesCount: number;
  stockIn7Days: number;
  stockOut7Days: number;
  recentInvoices: Invoice[];
  recentTransactions: RecentTransactionRow[];
}
