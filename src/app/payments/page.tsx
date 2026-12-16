'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Invoice, Party, Payment, PaymentMode, PaymentStatus, PaymentType } from '@/types/database';
import { formatCurrency, round2 } from '@/lib/gst';
import { hasPermission } from '@/lib/rbac';
import { generatePaymentReceiptPDF } from '@/lib/pdf';
import { validatePositiveNumber } from '@/lib/validation';
import { Badge, BadgeVariant } from '@/components/ui/Badge';
import { KpiCard } from '@/components/ui/KpiCard';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Pagination } from '@/components/ui/Pagination';
import { useToast } from '@/components/ui/Toast';

const PAGE_SIZE = 8;

const MODE_LABELS: Record<PaymentMode, string> = {
  bank_transfer: 'Bank Transfer',
  upi: 'UPI',
  cheque: 'Cheque',
  cash: 'Cash',
};

function formatLocalDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLocalTodayIso(): string {
  return formatLocalDate(new Date());
}

function getStatusBadge(status: PaymentStatus): BadgeVariant {
  if (status === 'completed') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'failed' || status === 'reversed') return 'danger';
  return 'default';
}

function PaymentsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { workspace, refreshWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const canManagePayments = hasPermission(workspace?.profile?.role, 'manage_payments');

  const [payments, setPayments] = useState<Payment[]>([]);
  const [totalPayments, setTotalPayments] = useState(0);
  const [summary, setSummary] = useState<{
    totalReceived: number;
    receivedCount: number;
    totalPaid: number;
    paidCount: number;
    methodTotals: Record<string, number>;
  }>({
    totalReceived: 0,
    receivedCount: 0,
    totalPaid: 0,
    paidCount: 0,
    methodTotals: { bank_transfer: 0, upi: 0, cheque: 0, cash: 0 },
  });
  const [pendingReceivables, setPendingReceivables] = useState(0);
  const [pendingPayables, setPendingPayables] = useState(0);
  const [totalPartiesCount, setTotalPartiesCount] = useState(0);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d' | 'month'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | PaymentType>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMode>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [page, setPage] = useState(1);

  // Modals
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [detailPayment, setDetailPayment] = useState<Payment | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);

  // Record / Edit Form State
  const [paymentType, setPaymentType] = useState<PaymentType>('received');
  const [paymentDate, setPaymentDate] = useState(getLocalTodayIso());
  const [partyId, setPartyId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('bank_transfer');
  const [paymentStatus, setPaymentStatus] = useState<'completed' | 'pending' | 'failed'>('completed');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pmtPage, partySummaryPage] = await Promise.all([
        DataService.getPaymentsPage({
          page,
          pageSize: PAGE_SIZE,
          q: debouncedQuery,
          type: typeFilter,
          mode: methodFilter,
          status: statusFilter,
          dateFilter,
        }),
        DataService.getPartiesPage({ page: 1, pageSize: 1 }),
      ]);
      setPayments(pmtPage.payments);
      setTotalPayments(pmtPage.total);
      setSummary(pmtPage.summary);
      setPendingReceivables(partySummaryPage.summary.totalReceivables);
      setPendingPayables(partySummaryPage.summary.totalPayables);
      setTotalPartiesCount(partySummaryPage.summary.totalCount);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load payments.');
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQuery, typeFilter, methodFilter, statusFilter, dateFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const ensureModalOptions = useCallback(async () => {
    if (parties.length > 0 && invoices.length > 0) {
      return { parties, invoices };
    }
    const [pts, invs] = await Promise.all([
      DataService.getPartiesWithBalances(),
      DataService.getInvoices(),
    ]);
    setParties(pts);
    setInvoices(invs);
    return { parties: pts, invoices: invs };
  }, [parties, invoices]);

  const openRecordModal = useCallback(
    async (presetPartyId?: string, presetInvoiceId?: string) => {
      if (!canManagePayments) {
        showToast('You do not have permission to record payments.', 'error');
        return;
      }
      setEditingPayment(null);
      setFormError('');
      try {
        const { parties: pts, invoices: invs } = await ensureModalOptions();
        const targetInv = presetInvoiceId
          ? invs.find((i) => i.id === presetInvoiceId)
          : undefined;
        const targetParty = presetPartyId
          ? pts.find((p) => p.id === presetPartyId)
          : targetInv
          ? pts.find((p) => p.id === targetInv.party_id)
          : pts.find((p) => p.is_active !== false) || pts[0];

        const inferredType: PaymentType =
          targetParty?.type === 'supplier' ? 'paid' : 'received';

        setPaymentType(inferredType);
        setPaymentDate(getLocalTodayIso());
        setPartyId(targetParty?.id || '');
        setInvoiceId(targetInv?.id || '');
        setAmount(
          targetInv
            ? round2(Math.max(0, targetInv.grand_total - targetInv.paid_amount))
            : targetParty?.outstanding_balance || 0
        );
        setPaymentMode(workspace?.settings?.default_payment_method || 'bank_transfer');
        setPaymentStatus('completed');
        setReferenceNo('');
        setNotes('');
        setIsRecordOpen(true);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Failed to load parties.', 'error');
      }
    },
    [canManagePayments, ensureModalOptions, showToast, workspace?.settings?.default_payment_method]
  );

  useEffect(() => {
    if (loading) return;
    if (searchParams.get('action') === 'record' && totalPartiesCount > 0) {
      void openRecordModal(
        searchParams.get('partyId') || undefined,
        searchParams.get('invoiceId') || undefined
      );
      router.replace('/payments', { scroll: false });
    }
  }, [loading, searchParams, totalPartiesCount, openRecordModal, router]);

  const openEditModal = (pay: Payment) => {
    if (!canManagePayments) return;
    setEditingPayment(pay);
    setFormError('');
    setPaymentType(pay.payment_type);
    setPaymentDate(pay.payment_date);
    setPartyId(pay.party_id);
    setInvoiceId(pay.invoice_id || '');
    setAmount(pay.amount);
    setPaymentMode(pay.payment_mode);
    setPaymentStatus(
      pay.status === 'pending' ? 'pending' : pay.status === 'failed' ? 'failed' : 'completed'
    );
    setReferenceNo(pay.reference_no || '');
    setNotes(pay.notes || '');
    setIsRecordOpen(true);
  };

  // Summary metrics (from server aggregates across all matching/completed records)
  const totalReceived = summary.totalReceived;
  const totalPaid = summary.totalPaid;

  const methodBreakdown = useMemo(() => {
    const totals: Record<PaymentMode, number> = {
      bank_transfer: Number(summary.methodTotals?.bank_transfer || 0),
      upi: Number(summary.methodTotals?.upi || 0),
      cheque: Number(summary.methodTotals?.cheque || 0),
      cash: Number(summary.methodTotals?.cash || 0),
    };
    const grand = Object.values(totals).reduce((s, v) => s + v, 0);
    return { totals, grand };
  }, [summary.methodTotals]);

  const filteredPartiesForType = useMemo(() => {
    return parties.filter(
      (p) =>
        p.is_active !== false &&
        (paymentType === 'received'
          ? p.type === 'customer' || p.type === 'both'
          : p.type === 'supplier' || p.type === 'both')
    );
  }, [parties, paymentType]);

  const openInvoicesForParty = useMemo(() => {
    if (paymentType !== 'received' || !partyId) return [];
    return invoices.filter(
      (i) =>
        i.party_id === partyId &&
        i.status !== 'draft' &&
        i.status !== 'cancelled' &&
        i.status !== 'paid'
    );
  }, [invoices, partyId, paymentType]);

  const selectedInvoice = invoices.find((i) => i.id === invoiceId);
  const selectedInvoiceRemaining = selectedInvoice
    ? round2(Math.max(0, selectedInvoice.grand_total - selectedInvoice.paid_amount))
    : 0;

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, typeFilter, methodFilter, statusFilter, dateFilter]);

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (editingPayment) {
      setSaving(true);
      try {
        await DataService.updatePayment(editingPayment.id, {
          payment_date: paymentDate,
          payment_mode: paymentMode,
          status: paymentStatus,
          reference_no: referenceNo,
          notes,
        });
        setIsRecordOpen(false);
        showToast(`Updated payment ${editingPayment.transaction_number}.`);
        await Promise.all([loadData(), refreshWorkspace()]);
      } catch (err: unknown) {
        setFormError(err instanceof Error ? err.message : 'Failed to update payment.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!partyId) {
      setFormError('Please select a party.');
      return;
    }
    const amtErr = validatePositiveNumber(Number(amount), 'Payment amount');
    if (amtErr) {
      setFormError(amtErr);
      return;
    }
    if (
      invoiceId &&
      paymentStatus === 'completed' &&
      Number(amount) > selectedInvoiceRemaining
    ) {
      setFormError(
        `Amount exceeds remaining invoice balance (${formatCurrency(selectedInvoiceRemaining)}).`
      );
      return;
    }

    setSaving(true);
    try {
      await DataService.recordPayment({
        payment_type: paymentType,
        party_id: partyId,
        invoice_id: invoiceId || null,
        payment_date: paymentDate,
        amount: Number(amount),
        payment_mode: paymentMode,
        status: paymentStatus === 'failed' ? 'pending' : paymentStatus,
        reference_no: referenceNo.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setIsRecordOpen(false);
      setParties([]);
      setInvoices([]);
      showToast('Payment recorded and balances updated in PostgreSQL.');
      await Promise.all([loadData(), refreshWorkspace()]);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleReversePayment = async (reason?: string) => {
    if (!reverseTarget) return;
    await DataService.reversePayment(reverseTarget.id, reason || 'Reversed by user');
    setParties([]);
    setInvoices([]);
    showToast(`Reversed ${reverseTarget.transaction_number} and updated invoice/ledger balances.`);
    await Promise.all([loadData(), refreshWorkspace()]);
  };

  const totalCashflow = totalReceived + totalPaid;
  const receivedPct = totalCashflow > 0 ? Math.round((totalReceived / totalCashflow) * 1000) / 10 : 0;
  const paidPct = totalCashflow > 0 ? Math.round((totalPaid / totalCashflow) * 1000) / 10 : 0;
  const netCashflow = round2(totalReceived - totalPaid);

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Header */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">Payments</h2>
            <span className="font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low border border-border-subtle text-light-on-surface-variant">
              Settlement Ledger
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            Track customer collections, supplier payments, UTR references, and invoice settlements.
          </p>
        </div>

        {canManagePayments && (
          <button
            type="button"
            disabled={totalPartiesCount === 0}
            onClick={() => void openRecordModal()}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded border border-light-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 shrink-0"
          >
            <span className="material-symbols-outlined text-title-md">payments</span>
            <span>+ Record Payment</span>
          </button>
        )}
      </section>

      {/* 4 Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch">
        <KpiCard
          label="Total Received"
          value={formatCurrency(totalReceived)}
          subtext={`${summary.receivedCount} customer receipts`}
          badgeText="Collections"
          badgeTone="success"
          icon="south_west"
          iconTone="success"
          valueTone="success"
        />
        <KpiCard
          label="Total Paid"
          value={formatCurrency(totalPaid)}
          subtext={`${summary.paidCount} supplier settlements`}
          badgeText="Payouts"
          badgeTone="neutral"
          icon="north_east"
          iconTone="danger"
        />
        <KpiCard
          label="Pending Receivables"
          value={formatCurrency(pendingReceivables)}
          subtext="Open customer balances"
          badgeText={pendingReceivables > 0 ? 'Due' : 'Settled'}
          badgeTone={pendingReceivables > 0 ? 'warning' : 'success'}
          icon="call_received"
          iconTone="warning"
          valueTone={pendingReceivables > 0 ? 'warning' : 'default'}
        />
        <KpiCard
          label="Pending Payables"
          value={formatCurrency(pendingPayables)}
          subtext="Open supplier balances"
          badgeText={pendingPayables > 0 ? 'Payable' : 'Settled'}
          badgeTone={pendingPayables > 0 ? 'danger' : 'success'}
          icon="call_made"
          iconTone="primary"
          valueTone={pendingPayables > 0 ? 'danger' : 'default'}
        />
      </section>

      {/* Collections vs Payouts & Methods Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch">
        <article className="lg:col-span-6 bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between border-b border-border-subtle pb-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Collections vs Payouts
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Completed settlement flow
              </p>
            </div>
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                netCashflow >= 0 ? 'text-success' : 'text-danger'
              }`}
            >
              Net {netCashflow >= 0 ? `+${formatCurrency(netCashflow)}` : formatCurrency(netCashflow)}
            </span>
          </header>

          <div className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <span className="font-title text-title-sm text-light-on-surface">
                  Payments Received (Customers)
                </span>
                <span className="font-mono text-mono-sm text-success tabular-nums">
                  {formatCurrency(totalReceived)} ({receivedPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 bg-light-surface-container rounded-sm overflow-hidden">
                <div className="h-full bg-light-secondary" style={{ width: `${receivedPct}%` }} />
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <span className="font-title text-title-sm text-light-on-surface">
                  Payments Made (Suppliers)
                </span>
                <span className="font-mono text-mono-sm text-danger tabular-nums">
                  {formatCurrency(totalPaid)} ({paidPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 bg-light-surface-container rounded-sm overflow-hidden">
                <div className="h-full bg-light-primary" style={{ width: `${paidPct}%` }} />
              </div>
            </div>
          </div>
        </article>

        <article className="lg:col-span-6 bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between border-b border-border-subtle pb-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Payment Methods Breakdown
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Volume across settlement channels
              </p>
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {formatCurrency(methodBreakdown.grand)}
            </span>
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            {(['bank_transfer', 'upi', 'cheque', 'cash'] as PaymentMode[]).map((mode) => {
              const val = methodBreakdown.totals[mode] || 0;
              const pct =
                methodBreakdown.grand > 0
                  ? Math.round((val / methodBreakdown.grand) * 1000) / 10
                  : 0;
              return (
                <div
                  key={mode}
                  className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-sm flex items-center justify-between"
                >
                  <div className="flex flex-col">
                    <span className="font-title text-title-sm text-light-on-surface">
                      {MODE_LABELS[mode]}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      {pct}% share
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {formatCurrency(val)}
                  </span>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      {error && (
        <div className="p-gutter-md rounded bg-danger-container text-on-danger-container font-body text-body-sm">
          {error}
        </div>
      )}

      {/* Payment History Table */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col">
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
                placeholder="Search party name, TXN ID, or UTR..."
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
              aria-label="Filter by payment type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | PaymentType)}
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            >
              <option value="all">All Types</option>
              <option value="received">Received</option>
              <option value="paid">Paid</option>
            </select>

            <select
              aria-label="Filter by payment method"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMode)}
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            >
              <option value="all">All Methods</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="upi">UPI</option>
              <option value="cheque">Cheque</option>
              <option value="cash">Cash</option>
            </select>

            <select
              aria-label="Filter by payment status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="reversed">Reversed</option>
            </select>
          </div>

          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            Showing {totalPayments} {totalPayments === 1 ? 'payment' : 'payments'}
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-border-subtle">
              <tr>
                <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Transaction ID
                </th>
                <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Date
                </th>
                <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Party Name
                </th>
                <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Payment Type
                </th>
                <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Invoice / Ref #
                </th>
                <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Method
                </th>
                <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                  Amount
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
                    Loading payments...
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No payment records match your filters.
                  </td>
                </tr>
              ) : (
                payments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-light-surface-container-low">
                    <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-mono text-mono-sm text-light-on-surface">
                      {pay.transaction_number}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {pay.payment_date}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-title text-title-sm text-light-on-surface">
                      <Link href={`/parties/${pay.party_id}/ledger`} className="hover:underline">
                        {pay.party?.name || 'Party'}
                      </Link>
                    </td>
                    <td className="px-gutter-sm py-gutter-sm whitespace-nowrap">
                      <Badge variant={pay.payment_type === 'received' ? 'success' : 'warning'}>
                        {pay.payment_type === 'received' ? 'Received' : 'Paid'}
                      </Badge>
                    </td>
                    <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-mono text-mono-sm text-light-on-surface-variant">
                      {pay.invoice ? (
                        <Link
                          href={`/invoices/${pay.invoice.id}`}
                          className="text-light-primary hover:underline"
                        >
                          {pay.invoice.invoice_number}
                        </Link>
                      ) : (
                        pay.reference_no || 'On-Account'
                      )}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-body text-body-sm text-light-on-surface">
                      {MODE_LABELS[pay.payment_mode]}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap">
                      <span
                        className={`font-mono text-mono-sm tabular-nums ${
                          pay.status === 'reversed' || pay.status === 'failed'
                            ? 'text-light-on-surface-variant line-through'
                            : pay.payment_type === 'received'
                            ? 'text-success'
                            : 'text-danger'
                        }`}
                      >
                        {pay.payment_type === 'received'
                          ? `+${formatCurrency(pay.amount)}`
                          : `-${formatCurrency(pay.amount)}`}
                      </span>
                    </td>
                    <td className="px-gutter-sm py-gutter-sm whitespace-nowrap">
                      <Badge variant={getStatusBadge(pay.status)}>{pay.status}</Badge>
                    </td>
                    <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-gutter-xs">
                        <button
                          type="button"
                          title="View Details"
                          onClick={() => setDetailPayment(pay)}
                          className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container"
                        >
                          <span className="material-symbols-outlined text-title-sm">
                            visibility
                          </span>
                        </button>
                        {pay.invoice && (
                          <button
                            type="button"
                            title="View Linked Invoice"
                            onClick={() => router.push(`/invoices/${pay.invoice!.id}`)}
                            className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-sm">
                              receipt_long
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          title="Download Receipt"
                          onClick={() => {
                            if (workspace?.company) {
                              generatePaymentReceiptPDF(pay, workspace.company);
                            }
                          }}
                          className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container"
                        >
                          <span className="material-symbols-outlined text-title-sm">download</span>
                        </button>
                        {canManagePayments && pay.status !== 'reversed' && (
                          <>
                            <button
                              type="button"
                              title="Edit Payment"
                              onClick={() => openEditModal(pay)}
                              className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container"
                            >
                              <span className="material-symbols-outlined text-title-sm">edit</span>
                            </button>
                            <button
                              type="button"
                              title="Reverse Payment"
                              onClick={() => setReverseTarget(pay)}
                              className="p-gutter-xs rounded text-light-on-surface-variant hover:text-danger hover:bg-danger-container"
                            >
                              <span className="material-symbols-outlined text-title-sm">undo</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={page}
          pageSize={PAGE_SIZE}
          totalItems={totalPayments}
          itemLabel="transactions"
          onPageChange={setPage}
        />
      </section>

      {/* Record / Edit Payment Modal */}
      <Modal
        isOpen={isRecordOpen}
        onClose={() => setIsRecordOpen(false)}
        title={editingPayment ? `Edit ${editingPayment.transaction_number}` : 'Record Payment'}
        subtitle={
          editingPayment
            ? 'Update settlement date, mode, status, or reference.'
            : 'Log a customer collection or supplier settlement in PostgreSQL.'
        }
        maxWidth="xl"
      >
        <form onSubmit={handleSavePayment} className="flex flex-col gap-gutter-md">
          {formError && (
            <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Payment Type *
              </label>
              <select
                disabled={Boolean(editingPayment)}
                value={paymentType}
                onChange={(e) => {
                  const t = e.target.value as PaymentType;
                  setPaymentType(t);
                  setInvoiceId('');
                  const firstMatch = parties.find((p) =>
                    t === 'received'
                      ? p.type === 'customer' || p.type === 'both'
                      : p.type === 'supplier' || p.type === 'both'
                  );
                  setPartyId(firstMatch?.id || '');
                }}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface disabled:opacity-60"
              >
                <option value="received">Received (Customer)</option>
                <option value="paid">Paid (Supplier)</option>
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Payment Date *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              />
            </div>

            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Select Party *
              </label>
              <select
                disabled={Boolean(editingPayment)}
                required
                value={partyId}
                onChange={(e) => {
                  setPartyId(e.target.value);
                  setInvoiceId('');
                }}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface disabled:opacity-60"
              >
                {filteredPartiesForType.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Balance: {formatCurrency(p.outstanding_balance || 0)}{' '}
                    {p.balance_direction})
                  </option>
                ))}
              </select>
            </div>

            {!editingPayment && paymentType === 'received' && (
              <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                <label className="font-label text-label-md text-light-on-surface">
                  Select Linked Invoice (Optional)
                </label>
                <select
                  value={invoiceId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setInvoiceId(id);
                    const inv = invoices.find((x) => x.id === id);
                    if (inv) {
                      setAmount(round2(Math.max(0, inv.grand_total - inv.paid_amount)));
                    }
                  }}
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
                >
                  <option value="">On-Account Payment (No Linked Invoice)</option>
                  {openInvoicesForParty.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} — Due{' '}
                      {formatCurrency(Math.max(0, inv.grand_total - inv.paid_amount))}
                    </option>
                  ))}
                </select>
                {selectedInvoice && (
                  <div className="px-gutter-sm py-gutter-xs rounded bg-warning-container text-on-warning-container flex items-center justify-between">
                    <span className="font-label text-label-sm uppercase">
                      Invoice Outstanding Balance
                    </span>
                    <span className="font-mono text-mono-sm tabular-nums">
                      {formatCurrency(selectedInvoiceRemaining)}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                disabled={Boolean(editingPayment)}
                required
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface disabled:opacity-60"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Payment Method *
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              >
                <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">Status</label>
              <select
                value={paymentStatus}
                onChange={(e) =>
                  setPaymentStatus(e.target.value as 'completed' | 'pending' | 'failed')
                }
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              >
                <option value="completed">Completed (Cleared)</option>
                <option value="pending">Pending (Cheque / Clearing)</option>
                {editingPayment && <option value="failed">Failed / Bounced</option>}
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Transaction Reference / UTR #
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="e.g. UTR-HDFC-99201482"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface"
              />
            </div>

            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional settlement remarks..."
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              />
            </div>
          </div>

          <footer className="pt-gutter-md border-t border-border-subtle flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setIsRecordOpen(false)}
              className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Payment'}
            </button>
          </footer>
        </form>
      </Modal>

      {/* Payment Details Modal */}
      <Modal
        isOpen={Boolean(detailPayment)}
        onClose={() => setDetailPayment(null)}
        title={detailPayment?.transaction_number || 'Payment Details'}
        eyebrow="Payment Details"
        maxWidth="lg"
      >
        {detailPayment && (
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex justify-between py-gutter-xs border-b border-border-subtle">
              <span className="font-body text-body-sm text-light-on-surface-variant">Party</span>
              <span className="font-title text-title-sm text-light-on-surface">
                {detailPayment.party?.name}
              </span>
            </div>
            <div className="flex justify-between py-gutter-xs border-b border-border-subtle">
              <span className="font-body text-body-sm text-light-on-surface-variant">Date</span>
              <span className="font-body text-body-sm text-light-on-surface">
                {detailPayment.payment_date}
              </span>
            </div>
            <div className="flex justify-between py-gutter-xs border-b border-border-subtle">
              <span className="font-body text-body-sm text-light-on-surface-variant">Method</span>
              <span className="font-body text-body-sm text-light-on-surface">
                {MODE_LABELS[detailPayment.payment_mode]}
              </span>
            </div>
            <div className="flex justify-between py-gutter-xs border-b border-border-subtle">
              <span className="font-body text-body-sm text-light-on-surface-variant">Amount</span>
              <span className="font-mono text-mono-lg text-success">
                {formatCurrency(detailPayment.amount)}
              </span>
            </div>
            <div className="flex justify-between py-gutter-xs border-b border-border-subtle">
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Linked Invoice
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface">
                {detailPayment.invoice?.invoice_number || 'On-Account'}
              </span>
            </div>
            <div className="flex justify-between py-gutter-xs border-b border-border-subtle">
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Transaction Reference
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface">
                {detailPayment.reference_no || '—'}
              </span>
            </div>
            {detailPayment.notes && (
              <div className="pt-gutter-xs">
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  Notes
                </span>
                <p className="mt-gutter-xs font-body text-body-sm bg-light-surface-container-low border border-border-subtle rounded p-gutter-sm">
                  {detailPayment.notes}
                </p>
              </div>
            )}
            <footer className="pt-gutter-md flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => {
                  if (workspace?.company) {
                    generatePaymentReceiptPDF(detailPayment, workspace.company);
                  }
                }}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Download Receipt PDF
              </button>
              <button
                type="button"
                onClick={() => setDetailPayment(null)}
                className="px-gutter-md py-gutter-sm rounded border border-border-strong font-label text-label-md"
              >
                Close
              </button>
            </footer>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        onConfirm={handleReversePayment}
        title={`Reverse Payment ${reverseTarget?.transaction_number || ''}`}
        message="Reversing this payment preserves the audit record as Reversed and automatically restores the unpaid balance on the linked invoice and party ledger."
        confirmLabel="Reverse Payment"
        variant="danger"
        requireReason
        reasonLabel="Reversal Reason"
        reasonPlaceholder="e.g. Cheque bounced or duplicate entry"
      />
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div className="py-12 text-center">Loading payments...</div>}>
        <PaymentsContent />
      </Suspense>
    </AppLayout>
  );
}
