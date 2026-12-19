import {
  Category,
  Company,
  CompanySettings,
  DashboardMetrics,
  Invoice,
  Item,
  LedgerEntry,
  NotificationItem,
  Party,
  Payment,
  PaymentMode,
  PaymentStatus,
  PaymentType,
  StockMovement,
  StockMovementType,
  StockReferenceType,
  TeamInvitation,
  TeamMember,
  WorkspaceContext,
} from '@/types/database';
import type { Gstr1Report } from '@/lib/gstr1';

function getCookieValue(name: string): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=')[1] || '') : '';
}

let cachedCsrfToken = '';
const cacheClearListeners = new Set<() => void>();

export function setClientCsrfToken(token?: string) {
  if (token) cachedCsrfToken = token;
}

export function onWorkspaceCacheClear(listener: () => void): () => void {
  cacheClearListeners.add(listener);
  return () => cacheClearListeners.delete(listener);
}

export function clearWorkspaceCache() {
  cachedCsrfToken = '';
  cacheClearListeners.forEach((fn) => fn());
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && method !== 'GET') {
    headers.set('Content-Type', 'application/json');
  }

  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = cachedCsrfToken || getCookieValue('stockflow_csrf');
    if (csrf) {
      headers.set('x-csrf-token', csrf);
    }
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      clearWorkspaceCache();
    }
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export interface ReportsResult {
  totalSales: number;
  totalPurchases: number;
  grossProfit: number;
  grossMarginPct: number;
  outstandingReceivables: number;
  outstandingPayables: number;
  paymentsReceived: number;
  paymentsMade: number;
  invoiceCount: number;
  totalStockValuation: number;
  lowStockCount: number;
  outOfStockCount: number;
  stockInCount: number;
  stockOutCount: number;
  monthlySales: Array<{ monthKey: string; label: string; invoices: number; sales: number; growthPct: number | null }>;
  topItems: Array<{ itemId: string; name: string; unit: string; qty: number; revenue: number }>;
  topCustomers: Array<{ partyId: string; name: string; invoices: number; revenue: number }>;
  itemVelocities: Array<{
    itemId: string;
    name: string;
    sku: string;
    category: string;
    soldQty: number;
    stockQty: number;
    turnover: number;
    valuation: number;
    velocity: 'Fast-Moving' | 'Moderate' | 'Slow-Moving';
  }>;
  gstTotals: {
    taxableSales: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalTax: number;
  };
  gstBySlab: Array<{
    gstRate: number;
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalTax: number;
  }>;
  gstr1: Gstr1Report;
  customerOutstandings: Party[];
  supplierOutstandings: Party[];
  filteredInvoices: Invoice[];
  filteredMovements: StockMovement[];
  filteredPayments: Payment[];
}

export const AuthService = {
  async login(email: string, password: string) {
    const res = await apiRequest<{
      user: { id: string; email: string; fullName: string; emailVerified: boolean };
      csrfToken: string;
      needsOnboarding: boolean;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setClientCsrfToken(res.csrfToken);
    return res;
  },

  async register(fullName: string, email: string, password: string, inviteToken?: string) {
    const res = await apiRequest<{
      user?: { id: string; email: string; fullName: string; emailVerified: boolean };
      csrfToken?: string;
      needsOnboarding?: boolean;
      requiresEmailVerification?: boolean;
      message?: string;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password, inviteToken }),
    });
    if (res.csrfToken) setClientCsrfToken(res.csrfToken);
    return res;
  },

  async logout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      clearWorkspaceCache();
    }
  },

  async verifyEmail(token: string) {
    return apiRequest<{ verified: boolean }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },

  async resendVerification() {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/resend-verification', {
      method: 'POST',
    });
  },

  async forgotPassword(email: string) {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(token: string, newPassword: string) {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
  },

  async changePassword(newPassword: string, currentPassword: string) {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ newPassword, currentPassword }),
    });
  },

  async deactivateOwnAccount() {
    return apiRequest<{ ok: boolean }>('/api/auth/account', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'deactivate' }),
    });
  },

  async uploadLogo(file: File): Promise<{ url: string; storageKey: string }> {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<{ url: string; storageKey: string }>('/api/files/upload', {
      method: 'POST',
      body: formData,
    });
  },

  async deleteLogo(url: string): Promise<void> {
    if (!url.startsWith('/api/files/')) return;
    await apiRequest(url, { method: 'DELETE' });
  },
};

export const DataService = {
  async getWorkspaceContext(): Promise<WorkspaceContext> {
    const ctx = await apiRequest<WorkspaceContext>('/api/auth/me');
    if (ctx.csrfToken) setClientCsrfToken(ctx.csrfToken);
    return ctx;
  },

  async bootstrapWorkspace(input: {
    companyName: string;
    ownerName: string;
    state: string;
    gstin?: string;
  }): Promise<string> {
    const res = await apiRequest<{ companyId: string }>('/api/companies', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.companyId;
  },

  async updateCompanyAndSettings(
    companyUpdates: Partial<Company>,
    settingsUpdates: Partial<CompanySettings>,
    profileUpdates?: { full_name?: string }
  ): Promise<void> {
    await apiRequest('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ companyUpdates, settingsUpdates, profileUpdates }),
    });
  },

  async getCategories(): Promise<Category[]> {
    const res = await apiRequest<{ categories: Category[] }>('/api/categories');
    return res.categories;
  },

  async createCategory(name: string, description?: string): Promise<Category> {
    const res = await apiRequest<{ category: Category }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    });
    return res.category;
  },

  async getItems(activeOnly = false): Promise<Item[]> {
    const qs = activeOnly ? '?activeOnly=true' : '';
    const res = await apiRequest<{ items: Item[] }>(`/api/items${qs}`);
    return res.items;
  },

  async getItemsPage(params: {
    page: number;
    pageSize: number;
    q?: string;
    category?: string;
    status?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
  }): Promise<{
    items: Item[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    categories: string[];
    summary: {
      totalCount: number;
      totalStockValue: number;
      lowStockCount: number;
      outOfStockCount: number;
    };
  }> {
    const sp = new URLSearchParams({
      page: String(params.page),
      pageSize: String(params.pageSize),
    });
    if (params.q) sp.set('q', params.q);
    if (params.category && params.category !== 'all') sp.set('category', params.category);
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.sortBy) sp.set('sortBy', params.sortBy);
    if (params.sortDir) sp.set('sortDir', params.sortDir);
    return apiRequest(`/api/items?${sp.toString()}`);
  },

  async saveItem(
    item: Omit<Item, 'id' | 'company_id' | 'created_at' | 'updated_at'> & { id?: string }
  ): Promise<Item> {
    if (item.id) {
      const res = await apiRequest<{ item: Item }>(`/api/items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify(item),
      });
      return res.item;
    }
    const res = await apiRequest<{ item: Item }>('/api/items', {
      method: 'POST',
      body: JSON.stringify(item),
    });
    return res.item;
  },

  async deleteItem(id: string): Promise<void> {
    await apiRequest(`/api/items/${id}`, { method: 'DELETE' });
  },

  async recordStockMovement(params: {
    itemId: string;
    type: StockMovementType;
    quantity: number;
    referenceType: StockReferenceType;
    partyId?: string | null;
    unitCost?: number | null;
    referenceNo?: string | null;
    warehouseShed?: string | null;
    note?: string | null;
  }): Promise<StockMovement> {
    const res = await apiRequest<{ movement: StockMovement }>('/api/stock-movements', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    return res.movement;
  },

  async getStockMovements(itemId?: string): Promise<StockMovement[]> {
    const qs = itemId ? `?itemId=${encodeURIComponent(itemId)}` : '';
    const res = await apiRequest<{ movements: StockMovement[] }>(`/api/stock-movements${qs}`);
    return res.movements;
  },

  async getStockMovementsPage(params: {
    page: number;
    pageSize: number;
    itemId?: string;
    type?: 'all' | 'in' | 'out';
    q?: string;
  }): Promise<{
    movements: StockMovement[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    const sp = new URLSearchParams({
      page: String(params.page),
      pageSize: String(params.pageSize),
    });
    if (params.itemId) sp.set('itemId', params.itemId);
    if (params.type && params.type !== 'all') sp.set('type', params.type);
    if (params.q) sp.set('q', params.q);
    return apiRequest(`/api/stock-movements?${sp.toString()}`);
  },

  async getParties(filterType?: 'customer' | 'supplier', activeOnly = false): Promise<Party[]> {
    const params = new URLSearchParams();
    if (filterType) params.set('type', filterType);
    if (activeOnly) params.set('activeOnly', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await apiRequest<{ parties: Party[] }>(`/api/parties${qs}`);
    return res.parties;
  },

  async getPartiesWithBalances(): Promise<Party[]> {
    const res = await apiRequest<{ parties: Party[] }>('/api/parties?withBalances=true');
    return res.parties;
  },

  async getPartiesPage(params: {
    page: number;
    pageSize: number;
    type?: 'all' | 'customer' | 'supplier';
    state?: string;
    activeStatus?: 'all' | 'active' | 'inactive';
    q?: string;
  }): Promise<{
    parties: Party[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    availableStates: string[];
    summary: {
      totalCount: number;
      activeCount: number;
      customersCount: number;
      suppliersCount: number;
      totalReceivables: number;
      totalPayables: number;
    };
  }> {
    const sp = new URLSearchParams({
      page: String(params.page),
      pageSize: String(params.pageSize),
      withBalances: 'true',
    });
    if (params.type && params.type !== 'all') sp.set('type', params.type);
    if (params.state && params.state !== 'all') sp.set('state', params.state);
    if (params.activeStatus && params.activeStatus !== 'all') {
      sp.set('activeStatus', params.activeStatus);
    }
    if (params.q) sp.set('q', params.q);
    return apiRequest(`/api/parties?${sp.toString()}`);
  },

  async saveParty(
    party: Omit<Party, 'id' | 'company_id' | 'created_at' | 'updated_at'> & { id?: string }
  ): Promise<Party> {
    if (party.id) {
      const res = await apiRequest<{ party: Party }>(`/api/parties/${party.id}`, {
        method: 'PATCH',
        body: JSON.stringify(party),
      });
      return res.party;
    }
    const res = await apiRequest<{ party: Party }>('/api/parties', {
      method: 'POST',
      body: JSON.stringify(party),
    });
    return res.party;
  },

  async deleteParty(id: string): Promise<void> {
    await apiRequest(`/api/parties/${id}`, { method: 'DELETE' });
  },

  async getInvoices(): Promise<Invoice[]> {
    const res = await apiRequest<{ invoices: Invoice[] }>('/api/invoices');
    return res.invoices;
  },

  async getInvoicesPage(params: {
    page: number;
    pageSize: number;
    q?: string;
    status?: string;
    dateFilter?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
  }): Promise<{
    invoices: Invoice[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    summary: {
      totalCount: number;
      draftCount: number;
      activeCount: number;
      paidCount: number;
      openCount: number;
      totalSales: number;
      totalTax: number;
      totalPaid: number;
      totalOutstanding: number;
      overdueAmount: number;
    };
  }> {
    const sp = new URLSearchParams({
      page: String(params.page),
      pageSize: String(params.pageSize),
    });
    if (params.q) sp.set('q', params.q);
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.dateFilter && params.dateFilter !== 'all') sp.set('dateFilter', params.dateFilter);
    if (params.sortBy) sp.set('sortBy', params.sortBy);
    if (params.sortDir) sp.set('sortDir', params.sortDir);
    return apiRequest(`/api/invoices?${sp.toString()}`);
  },

  async getInvoiceById(id: string): Promise<Invoice | null> {
    try {
      const res = await apiRequest<{ invoice: Invoice }>(`/api/invoices/${id}`);
      return res.invoice;
    } catch {
      return null;
    }
  },

  async saveInvoice(payload: {
    id?: string;
    party_id: string;
    invoice_number?: string;
    invoice_date: string;
    due_date?: string | null;
    payment_terms?: string;
    status: 'draft' | 'unpaid';
    notes?: string;
    terms?: string;
    items: Array<{
      item_id: string;
      quantity: number;
      rate: number;
      discount_pct: number;
      gst_rate: number;
    }>;
  }): Promise<string> {
    if (payload.id) {
      const res = await apiRequest<{ id: string }>(`/api/invoices/${payload.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      return res.id;
    }
    const res = await apiRequest<{ id: string }>('/api/invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.id;
  },

  async deleteDraftInvoice(invoiceId: string): Promise<void> {
    await apiRequest(`/api/invoices/${invoiceId}`, { method: 'DELETE' });
  },

  async issueDraftInvoice(invoiceId: string): Promise<void> {
    await apiRequest(`/api/invoices/${invoiceId}/issue`, { method: 'POST' });
  },

  async cancelInvoice(invoiceId: string, reason: string): Promise<void> {
    await apiRequest(`/api/invoices/${invoiceId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async getPayments(): Promise<Payment[]> {
    const res = await apiRequest<{ payments: Payment[] }>('/api/payments');
    return res.payments;
  },

  async getPaymentsPage(params: {
    page: number;
    pageSize: number;
    q?: string;
    type?: string;
    mode?: string;
    status?: string;
    dateFilter?: string;
  }): Promise<{
    payments: Payment[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    summary: {
      totalReceived: number;
      receivedCount: number;
      totalPaid: number;
      paidCount: number;
      methodTotals: Record<PaymentMode, number>;
    };
  }> {
    const sp = new URLSearchParams({
      page: String(params.page),
      pageSize: String(params.pageSize),
    });
    if (params.q) sp.set('q', params.q);
    if (params.type && params.type !== 'all') sp.set('type', params.type);
    if (params.mode && params.mode !== 'all') sp.set('mode', params.mode);
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.dateFilter && params.dateFilter !== 'all') sp.set('dateFilter', params.dateFilter);
    return apiRequest(`/api/payments?${sp.toString()}`);
  },

  async recordPayment(payload: {
    payment_type: PaymentType;
    party_id: string;
    invoice_id?: string | null;
    payment_date: string;
    amount: number;
    payment_mode: PaymentMode;
    status?: PaymentStatus;
    reference_no?: string;
    notes?: string;
  }): Promise<Payment> {
    const res = await apiRequest<{ payment: Payment }>('/api/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.payment;
  },

  async updatePayment(
    id: string,
    updates: {
      payment_date?: string;
      payment_mode?: PaymentMode;
      status?: 'completed' | 'pending' | 'failed';
      reference_no?: string;
      notes?: string;
    }
  ): Promise<void> {
    await apiRequest(`/api/payments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async reversePayment(paymentId: string, reason: string): Promise<void> {
    await apiRequest(`/api/payments/${paymentId}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async getPartyLedger(
    partyId: string
  ): Promise<{ party: Party; entries: LedgerEntry[]; currentBalance: number } | null> {
    try {
      return await apiRequest<{ party: Party; entries: LedgerEntry[]; currentBalance: number }>(
        `/api/parties/${partyId}/ledger`
      );
    } catch {
      return null;
    }
  },

  async getDashboardMetrics(): Promise<DashboardMetrics> {
    return apiRequest<DashboardMetrics>('/api/dashboard');
  },

  async getReportsData(dateFrom?: string, dateTo?: string): Promise<ReportsResult> {
    const params = new URLSearchParams();
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return apiRequest<ReportsResult>(`/api/reports${qs}`);
  },

  async getNotifications(): Promise<{
    notifications: NotificationItem[];
    lowStockItems: Item[];
    overdueInvoices: Invoice[];
  }> {
    return apiRequest('/api/notifications');
  },

  async markNotificationsRead(id?: string): Promise<void> {
    await apiRequest('/api/notifications', {
      method: 'PATCH',
      body: JSON.stringify({ id }),
    });
  },

  async globalSearch(
    q: string
  ): Promise<Array<{ id: string; label: string; sub: string; href: string; badge: string }>> {
    if (!q.trim()) return [];
    const res = await apiRequest<{
      results: Array<{ id: string; label: string; sub: string; href: string; badge: string }>;
    }>(`/api/search?q=${encodeURIComponent(q.trim())}`);
    return res.results;
  },

  async getTeam(): Promise<{ members: TeamMember[]; invitations: TeamInvitation[] }> {
    return apiRequest('/api/team');
  },

  async inviteTeamMember(email: string, role: Exclude<TeamMember['role'], 'owner'>) {
    return apiRequest<{ invitation: TeamInvitation }>('/api/team/invite', {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
  },

  async acceptTeamInvite(token: string) {
    return apiRequest<{ companyId: string; role: string }>('/api/team/accept-invite', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },

  async updateTeamMember(
    id: string,
    updates: { role?: Exclude<TeamMember['role'], 'owner'>; is_active?: boolean }
  ) {
    return apiRequest<{ ok: boolean }>(`/api/team/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async removeTeamMember(id: string) {
    return apiRequest<{ ok: boolean }>(`/api/team/${id}`, { method: 'DELETE' });
  },

  async revokeTeamInvitation(id: string) {
    return apiRequest<{ ok: boolean }>(`/api/team/${id}?kind=invitation`, { method: 'DELETE' });
  },
};
