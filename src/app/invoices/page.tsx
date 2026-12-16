'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Invoice, InvoiceStatus, Item, Party } from '@/types/database';
import {
  calculateLineTaxes,
  formatCurrency,
  getStateWithCode,
  GST_RATES,
  isInterstate,
  numberToWordsINR,
  round2,
} from '@/lib/gst';
import { hasPermission } from '@/lib/rbac';
import { downloadInvoicePDF } from '@/lib/pdf';
import { Badge, BadgeVariant } from '@/components/ui/Badge';
import { KpiCard } from '@/components/ui/KpiCard';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';

const PAGE_SIZE = 8;

interface FormLineItem {
  itemId: string;
  itemName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  availableStock: number;
  rate: number;
  discountPct: number;
  gstRate: number;
}

function getInvoiceBadge(status: InvoiceStatus): { variant: BadgeVariant; label: string } {
  switch (status) {
    case 'paid':
      return { variant: 'success', label: 'Paid' };
    case 'partial':
      return { variant: 'warning', label: 'Partially Paid' };
    case 'overdue':
      return { variant: 'danger', label: 'Overdue' };
    case 'unpaid':
      return { variant: 'danger', label: 'Unpaid' };
    case 'draft':
      return { variant: 'default', label: 'Draft' };
    case 'cancelled':
      return { variant: 'default', label: 'Cancelled' };
    default:
      return { variant: 'default', label: status };
  }
}

function formatLocalDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLocalTodayIso(): string {
  return formatLocalDate(new Date());
}

function addDaysToIso(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return formatLocalDate(dt);
}

function InvoicesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { workspace, refreshWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const canManageInvoices = hasPermission(workspace?.profile?.role, 'manage_invoices');
  const canManagePayments = hasPermission(workspace?.profile?.role, 'manage_payments');

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [totalInvoices, setTotalInvoices] = useState(0);
  const [summary, setSummary] = useState({
    totalCount: 0,
    draftCount: 0,
    activeCount: 0,
    paidCount: 0,
    openCount: 0,
    totalSales: 0,
    totalTax: 0,
    totalPaid: 0,
    totalOutstanding: 0,
    overdueAmount: 0,
  });
  const [customers, setCustomers] = useState<Party[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Workspace tabs: list | create | preview synced with URL
  const initialTab = (searchParams.get('tab') as 'list' | 'create' | 'preview') || 'list';
  const [activeTab, setActiveTab] = useState<'list' | 'create' | 'preview'>(
    ['list', 'create', 'preview'].includes(initialTab) ? initialTab : 'list'
  );
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d' | 'month'>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'created_at' | 'invoice_date' | 'due_date' | 'grand_total' | 'invoice_number'>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  // Cancel & Delete Draft dialogs
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [deleteDraftTarget, setDeleteDraftTarget] = useState<Invoice | null>(null);

  // Create / Edit Draft Form State
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(getLocalTodayIso());
  const [paymentTerms, setPaymentTerms] = useState('Net 30 Days');
  const [dueDate, setDueDate] = useState(addDaysToIso(getLocalTodayIso(), 30));
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('');
  const [lineItems, setLineItems] = useState<FormLineItem[]>([]);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const changeTab = useCallback(
    (nextTab: 'list' | 'create' | 'preview') => {
      setActiveTab(nextTab);
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab === 'list') params.delete('tab');
      else params.set('tab', nextTab);
      const qs = params.toString();
      router.push(qs ? `/invoices?${qs}` : '/invoices', { scroll: false });
    },
    [router, searchParams]
  );

  const loadFormCatalog = useCallback(async (force = false) => {
    if (catalogLoaded && !force) {
      return { customers, items };
    }
    const [custs, itms] = await Promise.all([
      DataService.getParties('customer'),
      DataService.getItems(),
    ]);
    setCustomers(custs);
    setItems(itms);
    setCatalogLoaded(true);
    return { customers: custs, items: itms };
  }, [catalogLoaded, customers, items]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const invPage = await DataService.getInvoicesPage({
        page,
        pageSize: PAGE_SIZE,
        q: debouncedQuery,
        status: statusFilter,
        dateFilter,
        sortBy,
        sortDir,
      });
      setInvoices(invPage.invoices);
      setTotalInvoices(invPage.total);
      setSummary(invPage.summary);
      setPreviewInvoice((prev) => {
        if (prev) return invPage.invoices.find((i) => i.id === prev.id) || prev;
        return invPage.invoices[0] || null;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQuery, statusFilter, dateFilter, sortBy, sortDir]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeTab === 'create' && canManageInvoices && !catalogLoaded) {
      void loadFormCatalog();
    }
  }, [activeTab, canManageInvoices, catalogLoaded, loadFormCatalog]);

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.is_active !== false),
    [customers]
  );
  const activeItems = useMemo(
    () => items.filter((i) => i.is_active !== false),
    [items]
  );

  const initCreateForm = useCallback(
    async (draft?: Invoice) => {
      setFormError('');
      const settings = workspace?.settings;
      const catalog = await loadFormCatalog();
      const availCusts = catalog.customers.filter((c) => c.is_active !== false);
      const availItems = catalog.items.filter((i) => i.is_active !== false);

      if (draft) {
        setEditingDraftId(draft.id);
        setSelectedPartyId(draft.party_id);
        setInvoiceNumber(draft.invoice_number);
        setInvoiceDate(draft.invoice_date);
        setPaymentTerms(draft.payment_terms || settings?.default_payment_terms || 'Net 30 Days');
        setDueDate(draft.due_date || draft.invoice_date);
        setNotes(draft.notes || '');
        setTerms(draft.terms || '');
        setLineItems(
          (draft.items || []).map((li) => {
            const master = catalog.items.find((i) => i.id === li.item_id);
            return {
              itemId: li.item_id,
              itemName: li.item_name,
              hsnCode: li.hsn_code || '',
              unit: li.unit,
              quantity: li.quantity,
              availableStock: master?.current_stock_qty ?? 0,
              rate: li.rate,
              discountPct: li.discount_pct || 0,
              gstRate: li.gst_rate,
            };
          })
        );
      } else {
        setEditingDraftId(null);
        const today = getLocalTodayIso();
        const dueDays = settings?.default_due_days ?? 30;
        const prefix = settings?.invoice_prefix || 'INV-2627-';
        const nextNo = String(settings?.next_invoice_number ?? 1).padStart(4, '0');
        setInvoiceNumber(`${prefix}${nextNo}`);
        setInvoiceDate(today);
        setPaymentTerms(settings?.default_payment_terms || 'Net 30 Days');
        setDueDate(addDaysToIso(today, dueDays));
        setNotes(settings?.invoice_footer_notes || '');
        setTerms(settings?.invoice_terms_conditions || '');
        setSelectedPartyId(availCusts[0]?.id || '');
        if (availItems.length > 0) {
          const first = availItems[0];
          setLineItems([
            {
              itemId: first.id,
              itemName: first.name,
              hsnCode: first.hsn_code || '',
              unit: first.unit_of_measure,
              quantity: 1,
              availableStock: first.current_stock_qty,
              rate: first.selling_price,
              discountPct: 0,
              gstRate: first.gst_rate ?? settings?.default_gst_rate ?? 18,
            },
          ]);
        } else {
          setLineItems([]);
        }
      }
    },
    [workspace?.settings, loadFormCatalog]
  );

  // Sync URL ?tab= on navigation/back-forward without destroying draft edits
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const resolved: 'list' | 'create' | 'preview' =
      tabParam === 'create' || tabParam === 'preview' ? tabParam : 'list';
    setActiveTab(resolved);
    if (resolved === 'create' && canManageInvoices && !editingDraftId && !invoiceNumber) {
      void initCreateForm();
    }
  }, [searchParams, canManageInvoices, editingDraftId, invoiceNumber, initCreateForm]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, statusFilter, dateFilter, sortBy, sortDir]);

  // Create Form Tax Computation
  const selectedCustomer = customers.find((c) => c.id === selectedPartyId);
  const autoDetectGst = workspace?.settings?.auto_detect_gst ?? true;
  const isInterStateTax = Boolean(
    autoDetectGst &&
      workspace?.company &&
      selectedCustomer &&
      isInterstate(workspace.company.state, selectedCustomer.state)
  );

  const taxExclusive = workspace?.settings?.tax_exclusive ?? true;

  const calculatedLines = useMemo(
    () =>
      lineItems.map((line) =>
        calculateLineTaxes(
          line.quantity,
          line.rate,
          line.gstRate,
          isInterStateTax,
          line.discountPct,
          taxExclusive
        )
      ),
    [lineItems, isInterStateTax, taxExclusive]
  );

  const formSubtotal = round2(calculatedLines.reduce((s, l) => s + l.taxableAmount, 0));
  const formDiscountTotal = round2(calculatedLines.reduce((s, l) => s + l.discountAmount, 0));
  const formCgst = round2(calculatedLines.reduce((s, l) => s + l.cgstAmount, 0));
  const formSgst = round2(calculatedLines.reduce((s, l) => s + l.sgstAmount, 0));
  const formIgst = round2(calculatedLines.reduce((s, l) => s + l.igstAmount, 0));
  const formTotalTax = round2(formCgst + formSgst + formIgst);
  const rawGrandTotal = round2(formSubtotal + formTotalTax);
  const roundOffEnabled = workspace?.settings?.round_off_total ?? true;
  const formGrandTotal = roundOffEnabled ? Math.round(rawGrandTotal) : rawGrandTotal;
  const formRoundOff = round2(formGrandTotal - rawGrandTotal);

  const handlePaymentTermsChange = (val: string) => {
    setPaymentTerms(val);
    const days =
      val === 'Due on Receipt' ? 0 : val === 'Net 15 Days' ? 15 : val === 'Net 45 Days' ? 45 : 30;
    setDueDate(addDaysToIso(invoiceDate, days));
  };

  const handleAddRow = () => {
    const pool = activeItems.length > 0 ? activeItems : items;
    if (pool.length === 0) return;
    const first = pool[0];
    setLineItems([
      ...lineItems,
      {
        itemId: first.id,
        itemName: first.name,
        hsnCode: first.hsn_code || '',
        unit: first.unit_of_measure,
        quantity: 1,
        availableStock: first.current_stock_qty,
        rate: first.selling_price,
        discountPct: 0,
        gstRate: first.gst_rate ?? workspace?.settings?.default_gst_rate ?? 18,
      },
    ]);
  };

  const handleSelectRowItem = (index: number, itemId: string) => {
    const it = items.find((x) => x.id === itemId);
    if (!it) return;
    const next = [...lineItems];
    next[index] = {
      ...next[index],
      itemId: it.id,
      itemName: it.name,
      hsnCode: it.hsn_code || '',
      unit: it.unit_of_measure,
      availableStock: it.current_stock_qty,
      rate: it.selling_price,
      gstRate: it.gst_rate ?? 18,
    };
    setLineItems(next);
  };

  const handleSaveInvoice = async (targetStatus: 'draft' | 'unpaid') => {
    setFormError('');
    if (!selectedPartyId) {
      setFormError('Please select a customer.');
      return;
    }
    if (lineItems.length === 0) {
      setFormError('Please add at least one line item.');
      return;
    }

    for (const line of lineItems) {
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
        setFormError(`Quantity for ${line.itemName} must be greater than zero.`);
        return;
      }
      if (!Number.isFinite(line.rate) || line.rate < 0) {
        setFormError(`Rate for ${line.itemName} cannot be negative.`);
        return;
      }
      if (!Number.isFinite(line.discountPct) || line.discountPct < 0 || line.discountPct > 100) {
        setFormError(`Discount percentage for ${line.itemName} must be between 0 and 100.`);
        return;
      }
    }

    const allowNegative = workspace?.settings?.allow_negative_stock ?? false;
    if (targetStatus === 'unpaid' && !allowNegative) {
      for (const line of lineItems) {
        if (line.quantity > line.availableStock) {
          setFormError(
            `Insufficient stock for "${line.itemName}": available ${line.availableStock} ${line.unit}, requested ${line.quantity} ${line.unit}.`
          );
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const savedId = await DataService.saveInvoice({
        id: editingDraftId || undefined,
        party_id: selectedPartyId,
        invoice_number: invoiceNumber.trim() || undefined,
        invoice_date: invoiceDate,
        due_date: dueDate || null,
        payment_terms: paymentTerms,
        status: targetStatus,
        notes,
        terms,
        items: lineItems.map((l) => ({
          item_id: l.itemId,
          quantity: Number(l.quantity),
          rate: Number(l.rate),
          discount_pct: Number(l.discountPct || 0),
          gst_rate: Number(l.gstRate),
        })),
      });

      showToast(
        targetStatus === 'draft'
          ? 'Invoice saved as Draft (stock untouched).'
          : 'GST Tax Invoice issued and stock deducted.'
      );
      setEditingDraftId(null);
      setCatalogLoaded(false);
      await Promise.all([loadData(), refreshWorkspace()]);
      const created = await DataService.getInvoiceById(savedId);
      if (created) {
        setPreviewInvoice(created);
        changeTab('preview');
      } else {
        changeTab('list');
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleIssueDraft = async (inv: Invoice) => {
    try {
      await DataService.issueDraftInvoice(inv.id);
      showToast(`Issued ${inv.invoice_number} and deducted stock.`);
      await Promise.all([loadData(), refreshWorkspace()]);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to issue draft.', 'error');
    }
  };

  const handleCancelInvoice = async (reason?: string) => {
    if (!cancelTarget) return;
    await DataService.cancelInvoice(cancelTarget.id, reason || 'Cancelled by user');
    showToast(`Cancelled ${cancelTarget.invoice_number} and restored stock.`);
    await Promise.all([loadData(), refreshWorkspace()]);
  };

  const handleDeleteDraft = async () => {
    if (!deleteDraftTarget) return;
    await DataService.deleteDraftInvoice(deleteDraftTarget.id);
    showToast(`Deleted draft ${deleteDraftTarget.invoice_number}.`);
    await Promise.all([loadData(), refreshWorkspace()]);
  };

  const handleDownloadPdf = (inv: Invoice) => {
    if (!workspace?.company) return;
    void downloadInvoicePDF(inv, workspace.company, workspace.settings);
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Page Header */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md print:hidden">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">Invoices</h2>
            <span className="font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low border border-border-subtle text-light-on-surface-variant">
              GST Tax Billing
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            Create and manage GST tax invoices, drafts, stock deductions, and PDF statements.
          </p>
        </div>

        {canManageInvoices && (
          <button
            type="button"
            onClick={() => {
              void initCreateForm();
              changeTab('create');
            }}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded border border-light-primary font-label text-label-lg hover:bg-light-primary-container shrink-0"
          >
            <span className="material-symbols-outlined text-title-md">add_circle</span>
            <span>+ Create Invoice</span>
          </button>
        )}
      </section>

      {/* 4 Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch print:hidden">
        <KpiCard
          label="Total Invoices"
          value={summary.totalCount}
          subtext={`${summary.draftCount} drafts`}
          badgeText="Issued & Drafts"
          badgeTone="neutral"
          icon="receipt_long"
          iconTone="primary"
        />
        <KpiCard
          label="Total Sales"
          value={formatCurrency(summary.totalSales)}
          subtext={`Incl. ${formatCurrency(summary.totalTax)} GST`}
          badgeText={`${summary.activeCount} active`}
          badgeTone="success"
          icon="trending_up"
          iconTone="success"
        />
        <KpiCard
          label="Paid Amount"
          value={formatCurrency(summary.totalPaid)}
          subtext={`${summary.paidCount} settled invoices`}
          badgeText={
            summary.totalSales > 0
              ? `${Math.round((summary.totalPaid / summary.totalSales) * 100)}% collected`
              : '0%'
          }
          badgeTone="success"
          icon="check_circle"
          iconTone="success"
          valueTone="success"
        />
        <KpiCard
          label="Outstanding Amount"
          value={formatCurrency(summary.totalOutstanding)}
          subtext={`${summary.openCount} invoices open`}
          badgeText={
            summary.overdueAmount > 0
              ? `${formatCurrency(summary.overdueAmount)} overdue`
              : 'On schedule'
          }
          badgeTone={summary.overdueAmount > 0 ? 'warning' : 'success'}
          icon="schedule"
          iconTone="warning"
          valueTone={summary.totalOutstanding > 0 ? 'warning' : 'default'}
        />
      </section>

      {error && (
        <div className="p-gutter-md rounded bg-danger-container text-on-danger-container font-body text-body-sm">
          {error}
        </div>
      )}

      {/* Main Workspace Tabs */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col">
        <div
          role="tablist"
          aria-label="Invoice Workspace Views"
          className="px-gutter-lg pt-gutter-sm border-b border-border-subtle flex flex-wrap items-center gap-gutter-md bg-light-surface-container-low print:hidden"
        >
          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'list'}
            onClick={() => changeTab('list')}
            className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg ${
              activeTab === 'list'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span>All Invoices</span>
            <span className="font-label text-label-sm px-gutter-xs rounded-sm bg-light-surface-container border border-border-subtle text-light-on-surface tabular-nums">
              {summary.totalCount}
            </span>
          </button>

          {canManageInvoices && (
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'create'}
              onClick={() => {
                if (!editingDraftId && !invoiceNumber) void initCreateForm();
                changeTab('create');
              }}
              className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg ${
                activeTab === 'create'
                  ? 'border-light-primary text-light-primary'
                  : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <span>{editingDraftId ? 'Edit Draft Invoice' : 'Create GST Invoice'}</span>
            </button>
          )}

          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'preview'}
            onClick={() => changeTab('preview')}
            className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg ${
              activeTab === 'preview'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span>GST Invoice Preview</span>
            {previewInvoice && (
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {previewInvoice.invoice_number}
              </span>
            )}
          </button>
        </div>

        {/* PANEL 1: All Invoices */}
        {activeTab === 'list' && (
          <div className="flex flex-col">
            <div className="p-gutter-md lg:px-gutter-lg border-b border-border-subtle flex flex-col xl:flex-row xl:items-center xl:justify-between gap-gutter-sm">
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-gutter-sm flex-1">
                <div className="flex items-center gap-gutter-sm bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs flex-1 min-w-[220px] max-w-sm focus-within:border-light-primary">
                  <span className="material-symbols-outlined text-title-md text-light-on-surface-variant">
                    search
                  </span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search invoice # or customer..."
                    className="w-full bg-transparent border-0 p-0 text-body-sm font-body text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Filter by date range"
                  value={dateFilter}
                  onChange={(e) =>
                    setDateFilter(e.target.value as 'all' | '7d' | '30d' | 'month')
                  }
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                >
                  <option value="all">All Dates</option>
                  <option value="month">This Month</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="30d">Last 30 Days</option>
                </select>

                <select
                  aria-label="Filter by invoice status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                >
                  <option value="all">All Statuses</option>
                  <option value="draft">Draft</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="partial">Partially Paid</option>
                  <option value="paid">Paid</option>
                  <option value="overdue">Overdue</option>
                  <option value="cancelled">Cancelled</option>
                </select>

                <select
                  aria-label="Sort invoices"
                  value={`${sortBy}:${sortDir}`}
                  onChange={(e) => {
                    const [col, dir] = e.target.value.split(':') as [
                      'created_at' | 'invoice_date' | 'due_date' | 'grand_total' | 'invoice_number',
                      'asc' | 'desc',
                    ];
                    setSortBy(col);
                    setSortDir(dir);
                  }}
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                >
                  <option value="created_at:desc">Newest Created</option>
                  <option value="invoice_date:desc">Invoice Date (Latest)</option>
                  <option value="due_date:asc">Due Date (Earliest)</option>
                  <option value="grand_total:desc">Amount (High-Low)</option>
                  <option value="invoice_number:asc">Invoice # (A-Z)</option>
                </select>
              </div>

              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                Showing {totalInvoices} {totalInvoices === 1 ? 'invoice' : 'invoices'}
              </span>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-light-surface-container-low border-b border-border-subtle">
                  <tr>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Invoice Number
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Customer
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Invoice Date
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Due Date
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Taxable Amt
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      GST Amt
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Total Amount
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Status
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                      >
                        Loading invoices...
                      </td>
                    </tr>
                  ) : invoices.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                      >
                        No invoices match your filters.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => {
                      const badge = getInvoiceBadge(inv.status);
                      return (
                        <tr key={inv.id} className="hover:bg-light-surface-container-low">
                          <td className="px-gutter-sm py-gutter-sm whitespace-nowrap">
                            <Link
                              href={`/invoices/${inv.id}`}
                              className="font-mono text-mono-sm text-light-primary hover:underline"
                            >
                              {inv.invoice_number}
                            </Link>
                          </td>
                          <td className="px-gutter-sm py-gutter-sm font-title text-title-sm text-light-on-surface">
                            {inv.party?.name || 'Customer'}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            {inv.invoice_date}
                          </td>
                          <td
                            className={`px-gutter-sm py-gutter-sm whitespace-nowrap font-body text-body-sm tabular-nums ${
                              inv.status === 'overdue'
                                ? 'text-danger'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {inv.due_date || '—'}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap font-mono text-mono-sm text-light-on-surface tabular-nums">
                            {formatCurrency(inv.subtotal)}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {formatCurrency(inv.total_tax)}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap font-mono text-mono-sm text-light-on-surface tabular-nums">
                            {formatCurrency(inv.grand_total)}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm whitespace-nowrap">
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-gutter-xs">
                              <button
                                type="button"
                                title="Preview Invoice"
                                onClick={() => {
                                  setPreviewInvoice(inv);
                                  changeTab('preview');
                                }}
                                className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container"
                              >
                                <span className="material-symbols-outlined text-title-sm">
                                  visibility
                                </span>
                              </button>
                              <button
                                type="button"
                                title="Download PDF"
                                onClick={() => handleDownloadPdf(inv)}
                                className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container"
                              >
                                <span className="material-symbols-outlined text-title-sm">
                                  picture_as_pdf
                                </span>
                              </button>
                              {canManageInvoices && inv.status === 'draft' && (
                                <>
                                  <button
                                    type="button"
                                    title="Edit Draft"
                                    onClick={() => {
                                      void initCreateForm(inv);
                                      changeTab('create');
                                    }}
                                    className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container"
                                  >
                                    <span className="material-symbols-outlined text-title-sm">
                                      edit
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    title="Issue Draft (Deduct Stock)"
                                    onClick={() => handleIssueDraft(inv)}
                                    className="p-gutter-xs rounded text-light-secondary hover:bg-success-container"
                                  >
                                    <span className="material-symbols-outlined text-title-sm">
                                      send
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    title="Delete Draft"
                                    onClick={() => setDeleteDraftTarget(inv)}
                                    className="p-gutter-xs rounded text-light-on-surface-variant hover:text-danger hover:bg-danger-container"
                                  >
                                    <span className="material-symbols-outlined text-title-sm">
                                      delete
                                    </span>
                                  </button>
                                </>
                              )}
                              {canManagePayments &&
                                inv.status !== 'draft' &&
                                inv.status !== 'paid' &&
                                inv.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    title="Record Payment"
                                    onClick={() =>
                                      router.push(
                                        `/payments?action=record&invoiceId=${inv.id}&partyId=${inv.party_id}`
                                      )
                                    }
                                    className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-secondary hover:bg-light-surface-container"
                                  >
                                    <span className="material-symbols-outlined text-title-sm">
                                      payments
                                    </span>
                                  </button>
                                )}
                              {canManageInvoices && inv.status !== 'cancelled' && inv.paid_amount === 0 && (
                                <button
                                  type="button"
                                  title="Cancel Invoice"
                                  onClick={() => setCancelTarget(inv)}
                                  className="p-gutter-xs rounded text-light-on-surface-variant hover:text-danger hover:bg-danger-container"
                                >
                                  <span className="material-symbols-outlined text-title-sm">
                                    cancel
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={page}
              pageSize={PAGE_SIZE}
              totalItems={totalInvoices}
              itemLabel="invoices"
              onPageChange={setPage}
            />
          </div>
        )}

        {/* PANEL 2: Create / Edit Draft GST Invoice */}
        {activeTab === 'create' && (
          <div className="p-gutter-lg flex flex-col gap-gutter-lg">
            {!canManageInvoices ? (
              <div className="p-gutter-lg rounded bg-warning-container text-on-warning-container flex flex-col gap-gutter-sm">
                <span className="font-title text-title-sm">Access Restricted</span>
                <p className="font-body text-body-sm">
                  Your current role ({workspace?.profile?.role || 'viewer'}) has read-only access
                  to invoices. Contact your workspace owner or admin to request billing
                  permissions.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={() => changeTab('list')}
                    className="px-gutter-sm py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md"
                  >
                    Back to Invoices
                  </button>
                </div>
              </div>
            ) : (
              <>
                {formError && (
                  <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm">
                    {formError}
                  </div>
                )}

                {!catalogLoaded ? (
                  <div className="py-12 text-center font-body text-body-sm text-light-on-surface-variant">
                    Loading customer and item catalog...
                  </div>
                ) : activeCustomers.length === 0 || activeItems.length === 0 ? (
              <div className="p-gutter-lg rounded bg-warning-container text-on-warning-container flex flex-col gap-gutter-sm">
                <span className="font-title text-title-sm">
                  Setup required before creating an invoice
                </span>
                <p className="font-body text-body-sm">
                  You need at least one Customer in Parties and one Item in Inventory to generate a
                  GST tax invoice.
                </p>
                <div className="flex gap-gutter-sm">
                  {activeCustomers.length === 0 && (
                    <Link
                      href="/parties?action=add"
                      className="px-gutter-sm py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md"
                    >
                      + Add Customer
                    </Link>
                  )}
                  {activeItems.length === 0 && (
                    <Link
                      href="/items?action=add"
                      className="px-gutter-sm py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md"
                    >
                      + Add Item
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                  {/* Customer Details */}
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-sm">
                    <h3 className="font-title text-title-md text-light-on-surface border-b border-border-subtle pb-gutter-xs">
                      Customer Details
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                      <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                        <label className="font-label text-label-md text-light-on-surface">
                          Select Customer *
                        </label>
                        <select
                          value={selectedPartyId}
                          onChange={(e) => setSelectedPartyId(e.target.value)}
                          className="bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                        >
                          {customers
                            .filter((c) => c.is_active !== false || c.id === selectedPartyId)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({c.state})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="flex flex-col gap-gutter-xs">
                        <label className="font-label text-label-md text-light-on-surface">
                          Customer GSTIN
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={selectedCustomer?.gstin || 'Unregistered (URP)'}
                          className="bg-light-surface-container border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface"
                        />
                      </div>

                      <div className="flex flex-col gap-gutter-xs">
                        <label className="font-label text-label-md text-light-on-surface">
                          Place of Supply / GST Rule
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={
                            selectedCustomer
                              ? `${getStateWithCode(selectedCustomer.state)} (${
                                  isInterStateTax ? 'IGST' : 'CGST+SGST'
                                })`
                              : '—'
                          }
                          className="bg-light-surface-container border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                        />
                      </div>

                      <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                        <label className="font-label text-label-md text-light-on-surface">
                          Billing Address
                        </label>
                        <textarea
                          rows={2}
                          readOnly
                          value={
                            selectedCustomer
                              ? `${selectedCustomer.address || ''}${
                                  selectedCustomer.city ? ', ' + selectedCustomer.city : ''
                                } ${selectedCustomer.state} ${selectedCustomer.pincode || ''}`.trim()
                              : ''
                          }
                          className="bg-light-surface-container border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Invoice Details */}
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-sm">
                    <h3 className="font-title text-title-md text-light-on-surface border-b border-border-subtle pb-gutter-xs">
                      Invoice Details
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs">
                        <label className="font-label text-label-md text-light-on-surface">
                          Invoice Number *
                        </label>
                        <input
                          type="text"
                          value={invoiceNumber}
                          onChange={(e) => setInvoiceNumber(e.target.value)}
                          className="bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface"
                        />
                      </div>

                      <div className="flex flex-col gap-gutter-xs">
                        <label className="font-label text-label-md text-light-on-surface">
                          Payment Terms
                        </label>
                        <select
                          value={paymentTerms}
                          onChange={(e) => handlePaymentTermsChange(e.target.value)}
                          className="bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                        >
                          <option value="Net 30 Days">Net 30 Days</option>
                          <option value="Net 15 Days">Net 15 Days</option>
                          <option value="Net 45 Days">Net 45 Days</option>
                          <option value="Due on Receipt">Due on Receipt</option>
                        </select>
                      </div>

                      <div className="flex flex-col gap-gutter-xs">
                        <label className="font-label text-label-md text-light-on-surface">
                          Invoice Date *
                        </label>
                        <input
                          type="date"
                          value={invoiceDate}
                          onChange={(e) => setInvoiceDate(e.target.value)}
                          className="bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                        />
                      </div>

                      <div className="flex flex-col gap-gutter-xs">
                        <label className="font-label text-label-md text-light-on-surface">
                          Due Date *
                        </label>
                        <input
                          type="date"
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="border border-border-subtle rounded overflow-hidden flex flex-col">
                  <div className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle flex items-center justify-between gap-gutter-sm">
                    <h3 className="font-title text-title-md text-light-on-surface">
                      Line Items (Stock is deducted only when issued, not for Drafts)
                    </h3>
                    <button
                      type="button"
                      onClick={handleAddRow}
                      className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:border-light-primary"
                    >
                      <span className="material-symbols-outlined text-title-sm">add</span>
                      <span>Add Another Item</span>
                    </button>
                  </div>

                  <div className="w-full overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead className="bg-light-surface-container-low border-b border-border-subtle">
                        <tr>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant min-w-[210px]">
                            Item Name
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            HSN/SAC
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Qty
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Unit
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Rate (₹)
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Disc %
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            GST %
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Amount (₹)
                          </th>
                          <th className="px-gutter-sm py-gutter-xs" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {lineItems.map((line, idx) => {
                          const calc = calculatedLines[idx];
                          const overStock = line.quantity > line.availableStock;
                          return (
                            <tr key={idx}>
                              <td className="px-gutter-sm py-gutter-sm">
                                <select
                                  value={line.itemId}
                                  onChange={(e) => handleSelectRowItem(idx, e.target.value)}
                                  className="w-full bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-xs py-gutter-xs text-body-sm font-body text-light-on-surface"
                                >
                                  {items
                                    .filter((it) => it.is_active !== false || it.id === line.itemId)
                                    .map((it) => (
                                      <option key={it.id} value={it.id}>
                                        {it.name} (Avail: {it.current_stock_qty} {it.unit_of_measure})
                                      </option>
                                    ))}
                                </select>
                                {overStock && (
                                  <span className="font-body text-body-sm text-danger block mt-gutter-xs">
                                    Exceeds available stock ({line.availableStock} {line.unit})
                                  </span>
                                )}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                                {line.hsnCode || '—'}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right">
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  value={line.quantity}
                                  onChange={(e) => {
                                    const next = [...lineItems];
                                    next[idx].quantity = Number(e.target.value);
                                    setLineItems(next);
                                  }}
                                  className="w-20 text-right bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-xs py-gutter-xs text-mono-sm font-mono"
                                />
                              </td>
                              <td className="px-gutter-sm py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                                {line.unit}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={line.rate}
                                  onChange={(e) => {
                                    const next = [...lineItems];
                                    next[idx].rate = Number(e.target.value);
                                    setLineItems(next);
                                  }}
                                  className="w-24 text-right bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-xs py-gutter-xs text-mono-sm font-mono"
                                />
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.5"
                                  value={line.discountPct}
                                  onChange={(e) => {
                                    const next = [...lineItems];
                                    next[idx].discountPct = Number(e.target.value);
                                    setLineItems(next);
                                  }}
                                  className="w-16 text-right bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-xs py-gutter-xs text-mono-sm font-mono"
                                />
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right">
                                <select
                                  value={line.gstRate}
                                  onChange={(e) => {
                                    const next = [...lineItems];
                                    next[idx].gstRate = Number(e.target.value);
                                    setLineItems(next);
                                  }}
                                  className="bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-xs py-gutter-xs text-mono-sm font-mono"
                                >
                                  {GST_RATES.map((r) => (
                                    <option key={r} value={r}>
                                      {r}%
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface tabular-nums">
                                {formatCurrency(calc.totalAmount)}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-center">
                                <button
                                  type="button"
                                  disabled={lineItems.length <= 1}
                                  onClick={() =>
                                    setLineItems(lineItems.filter((_, i) => i !== idx))
                                  }
                                  className="p-gutter-xs text-light-on-surface-variant hover:text-danger disabled:opacity-30"
                                  aria-label="Remove item row"
                                >
                                  <span className="material-symbols-outlined text-title-sm">
                                    delete
                                  </span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Notes & GST Summary */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
                  <div className="lg:col-span-7 flex flex-col gap-gutter-sm">
                    <div className="flex flex-col gap-gutter-xs">
                      <label className="font-label text-label-md text-light-on-surface">
                        Notes
                      </label>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Dispatch notes or PO reference..."
                        className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                      />
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <label className="font-label text-label-md text-light-on-surface">
                        Terms and Conditions
                      </label>
                      <textarea
                        rows={2}
                        value={terms}
                        onChange={(e) => setTerms(e.target.value)}
                        className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                      />
                    </div>
                  </div>

                  <div className="lg:col-span-5 bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-sm">
                    {formDiscountTotal > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          Discount
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          -{formatCurrency(formDiscountTotal)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Subtotal (Taxable)
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                        {formatCurrency(formSubtotal)}
                      </span>
                    </div>
                    {isInterStateTax ? (
                      <div className="flex items-center justify-between">
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          IGST (Inter-state)
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {formatCurrency(formIgst)}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            CGST (Intra-state)
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                            {formatCurrency(formCgst)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            SGST (Intra-state)
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                            {formatCurrency(formSgst)}
                          </span>
                        </div>
                      </>
                    )}
                    {roundOffEnabled && formRoundOff !== 0 && (
                      <div className="flex items-center justify-between">
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          Round Off
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {formRoundOff > 0 ? `+${formRoundOff}` : formRoundOff}
                        </span>
                      </div>
                    )}
                    <div className="pt-gutter-sm border-t border-border-strong flex items-center justify-between">
                      <span className="font-title text-title-md text-light-on-surface">
                        Grand Total
                      </span>
                      <span className="font-headline text-headline-md text-light-primary tabular-nums">
                        {formatCurrency(formGrandTotal)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Form Footer Actions */}
                <footer className="pt-gutter-md border-t border-border-subtle flex flex-wrap items-center justify-end gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDraftId(null);
                      changeTab('list');
                    }}
                    className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSaveInvoice('draft')}
                    className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-low text-light-on-surface font-label text-label-lg hover:bg-light-surface-container disabled:opacity-50"
                  >
                    Save as Draft
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSaveInvoice('unpaid')}
                    className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
                  >
                    {submitting ? 'Generating...' : 'Save and Generate Invoice'}
                  </button>
                </footer>
              </>
            )}
              </>
            )}
          </div>
        )}

        {/* PANEL 3: GST Invoice Preview */}
        {activeTab === 'preview' && (
          <div className="p-gutter-lg flex flex-col gap-gutter-md bg-light-surface-container-low">
            {!previewInvoice ? (
              <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
                No invoice selected for preview.
              </div>
            ) : (
              <>
                <div className="max-w-4xl w-full mx-auto flex flex-wrap items-center justify-between gap-gutter-sm print:hidden">
                  <div className="flex items-center gap-gutter-sm">
                    <Badge variant={getInvoiceBadge(previewInvoice.status).variant}>
                      {getInvoiceBadge(previewInvoice.status).label}
                    </Badge>
                    <Link
                      href={`/invoices/${previewInvoice.id}`}
                      className="font-label text-label-md text-light-primary hover:underline"
                    >
                      Open full detail &amp; payment receipts →
                    </Link>
                  </div>
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    {canManageInvoices && previewInvoice.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => handleIssueDraft(previewInvoice)}
                        className="px-gutter-md py-gutter-xs rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
                      >
                        Issue Draft Invoice
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(previewInvoice)}
                      className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md"
                    >
                      <span className="material-symbols-outlined text-title-sm text-light-primary">
                        picture_as_pdf
                      </span>
                      <span>Download PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md"
                    >
                      <span className="material-symbols-outlined text-title-sm">print</span>
                      <span>Print</span>
                    </button>
                  </div>
                </div>

                <div className="max-w-4xl w-full mx-auto bg-light-surface-container-lowest border border-border-strong rounded p-gutter-xl flex flex-col gap-gutter-lg">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-md border-b border-border-strong pb-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm uppercase text-light-primary">
                        {previewInvoice.status === 'draft'
                          ? 'Draft Invoice'
                          : previewInvoice.status === 'cancelled'
                          ? 'Cancelled Invoice'
                          : 'Tax Invoice'}
                      </span>
                      <h3 className="font-headline text-headline-md text-light-on-surface">
                        {workspace?.company?.name}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {workspace?.company?.address}
                        {workspace?.company?.city ? `, ${workspace.company.city}` : ''}{' '}
                        {workspace?.company?.pincode}
                      </p>
                      <span className="font-mono text-mono-sm text-light-on-surface">
                        GSTIN: {workspace?.company?.gstin || 'Unregistered'} · State:{' '}
                        {getStateWithCode(workspace?.company?.state || 'Maharashtra')}
                      </span>
                    </div>

                    <div className="flex flex-col sm:items-end gap-gutter-xs">
                      <span className="font-mono text-mono-lg text-light-on-surface">
                        {previewInvoice.invoice_number}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        Invoice Date: {previewInvoice.invoice_date}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        Due Date: {previewInvoice.due_date || 'On Receipt'}
                      </span>
                    </div>
                  </div>

                  {/* Billed To */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md bg-light-surface-container-low border border-border-subtle rounded p-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                        Billed To
                      </span>
                      <span className="font-title text-title-sm text-light-on-surface">
                        {previewInvoice.party?.name}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        {previewInvoice.party?.address}
                        {previewInvoice.party?.city ? `, ${previewInvoice.party.city}` : ''}{' '}
                        {previewInvoice.party?.pincode}
                      </span>
                    </div>
                    <div className="flex flex-col gap-gutter-xs sm:items-end">
                      <span className="font-mono text-mono-sm text-light-on-surface">
                        GSTIN: {previewInvoice.party?.gstin || 'URP'}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Place of Supply: {getStateWithCode(previewInvoice.place_of_supply)}
                      </span>
                    </div>
                  </div>

                  {/* Itemized Table */}
                  <div className="w-full overflow-x-auto border border-border-subtle rounded">
                    <table className="w-full border-collapse text-left">
                      <thead className="bg-light-surface-container-low border-b border-border-subtle">
                        <tr>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Item &amp; Description
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            HSN
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Qty
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Rate
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Taxable
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            GST
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Total
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {(previewInvoice.items || []).map((li, idx) => (
                          <tr key={li.id || idx}>
                            <td className="px-gutter-sm py-gutter-sm font-body text-body-sm text-light-on-surface">
                              {li.item_name}
                            </td>
                            <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                              {li.hsn_code || '—'}
                            </td>
                            <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                              {li.quantity} {li.unit}
                            </td>
                            <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                              {formatCurrency(li.rate)}
                            </td>
                            <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                              {formatCurrency(li.taxable_amount)}
                            </td>
                            <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                              {formatCurrency(li.cgst_amount + li.sgst_amount + li.igst_amount)} (
                              {li.gst_rate}%)
                            </td>
                            <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface tabular-nums">
                              {formatCurrency(li.total_amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Totals & Words */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg pt-gutter-sm">
                    <div className="flex flex-col justify-between gap-gutter-md">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Amount in Words
                        </span>
                        <p className="font-title text-title-sm text-light-on-surface">
                          {numberToWordsINR(previewInvoice.grand_total)}
                        </p>
                      </div>
                      {workspace?.settings?.show_signature && (
                        <div className="pt-gutter-md border-t border-border-subtle flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                            For {workspace?.company?.name}
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface mt-gutter-md">
                            Authorized Signatory
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                      {(previewInvoice.discount_total || 0) > 0 && (
                        <div className="flex items-center justify-between">
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            Discount
                          </span>
                          <span className="font-mono text-mono-sm text-success tabular-nums">
                            -{formatCurrency(previewInvoice.discount_total)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          Taxable Value
                        </span>
                        <span className="font-mono text-mono-sm tabular-nums">
                          {formatCurrency(previewInvoice.subtotal)}
                        </span>
                      </div>
                      {previewInvoice.is_interstate ? (
                        <div className="flex items-center justify-between">
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            IGST
                          </span>
                          <span className="font-mono text-mono-sm tabular-nums">
                            {formatCurrency(previewInvoice.igst_amount)}
                          </span>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between">
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              CGST
                            </span>
                            <span className="font-mono text-mono-sm tabular-nums">
                              {formatCurrency(previewInvoice.cgst_amount)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="font-body text-body-sm text-light-on-surface-variant">
                              SGST
                            </span>
                            <span className="font-mono text-mono-sm tabular-nums">
                              {formatCurrency(previewInvoice.sgst_amount)}
                            </span>
                          </div>
                        </>
                      )}
                      {Math.abs(previewInvoice.round_off || 0) > 0.001 && (
                        <div className="flex items-center justify-between">
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            Round Off
                          </span>
                          <span className="font-mono text-mono-sm tabular-nums">
                            {previewInvoice.round_off > 0 ? '+' : ''}
                            {formatCurrency(previewInvoice.round_off)}
                          </span>
                        </div>
                      )}
                      <div className="pt-gutter-sm mt-gutter-xs border-t border-border-strong flex items-center justify-between">
                        <span className="font-title text-title-md text-light-on-surface">
                          Grand Total
                        </span>
                        <span className="font-headline text-headline-md text-light-primary tabular-nums">
                          {formatCurrency(previewInvoice.grand_total)}
                        </span>
                      </div>
                    </div>
                  </div>
                  {(previewInvoice.notes || previewInvoice.terms) && (
                    <div className="pt-gutter-sm border-t border-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                      {previewInvoice.notes && (
                        <div>
                          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                            Notes
                          </span>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-gutter-xs">
                            {previewInvoice.notes}
                          </p>
                        </div>
                      )}
                      {previewInvoice.terms && (
                        <div>
                          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                            Terms &amp; Conditions
                          </span>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-gutter-xs">
                            {previewInvoice.terms}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelInvoice}
        title={`Cancel Invoice ${cancelTarget?.invoice_number || ''}`}
        message="Cancelling an issued invoice will mark it as Cancelled and automatically restore deducted stock quantities in PostgreSQL."
        confirmLabel="Cancel Invoice"
        variant="danger"
        requireReason
        reasonLabel="Cancellation Reason"
        reasonPlaceholder="e.g. Customer cancelled order before dispatch"
      />

      <ConfirmDialog
        isOpen={Boolean(deleteDraftTarget)}
        onClose={() => setDeleteDraftTarget(null)}
        onConfirm={handleDeleteDraft}
        title={`Delete Draft ${deleteDraftTarget?.invoice_number || ''}`}
        message="This will permanently delete the draft invoice. No stock movements were deducted for this draft."
        confirmLabel="Delete Draft"
        variant="danger"
      />
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div className="py-12 text-center">Loading invoices...</div>}>
        <InvoicesContent />
      </Suspense>
    </AppLayout>
  );
}
