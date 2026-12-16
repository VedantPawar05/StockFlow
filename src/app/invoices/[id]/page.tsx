'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Invoice, Payment } from '@/types/database';
import { formatCurrency, getStateWithCode, numberToWordsINR } from '@/lib/gst';
import { hasPermission } from '@/lib/rbac';
import { downloadInvoicePDF } from '@/lib/pdf';
import { Badge, BadgeVariant } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/Toast';

function getBadgeVariant(status: string): BadgeVariant {
  if (status === 'paid') return 'success';
  if (status === 'partial') return 'warning';
  if (status === 'unpaid' || status === 'overdue') return 'danger';
  return 'default';
}

function InvoiceDetailContent() {
  const params = useParams();
  const router = useRouter();
  const invoiceId = params.id as string;
  const { workspace, refreshWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const canManageInvoices = hasPermission(workspace?.profile?.role, 'manage_invoices');
  const canManagePayments = hasPermission(workspace?.profile?.role, 'manage_payments');

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelOpen, setCancelOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [inv, allPayments] = await Promise.all([
        DataService.getInvoiceById(invoiceId),
        DataService.getPayments(),
      ]);
      setInvoice(inv);
      setPayments(allPayments.filter((p) => p.invoice_id === invoiceId));
    } finally {
      setLoading(false);
    }
  }, [invoiceId]);

  useEffect(() => {
    if (invoiceId) loadData();
  }, [invoiceId, loadData]);

  if (loading) {
    return (
      <div className="py-20 text-center font-body text-body-md text-light-on-surface-variant">
        Loading invoice details...
      </div>
    );
  }

  if (!invoice || !workspace?.company) {
    return (
      <div className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
        <p className="font-title text-title-md text-light-on-surface">Invoice not found.</p>
        <Link href="/invoices" className="font-label text-label-md text-light-primary hover:underline">
          Back to Invoices
        </Link>
      </div>
    );
  }

  const balanceDue = Math.max(0, invoice.grand_total - invoice.paid_amount);

  const handleIssueDraft = async () => {
    try {
      await DataService.issueDraftInvoice(invoice.id);
      showToast('Draft issued and stock deducted.');
      await Promise.all([loadData(), refreshWorkspace()]);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to issue draft.', 'error');
    }
  };

  const handleCancel = async (reason?: string) => {
    await DataService.cancelInvoice(invoice.id, reason || 'Cancelled');
    showToast('Invoice cancelled and stock restored.');
    await Promise.all([loadData(), refreshWorkspace()]);
  };

  return (
    <div className="flex flex-col gap-gutter-xl max-w-4xl mx-auto w-full pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md print:hidden">
        <div className="flex items-center gap-gutter-sm">
          <Link
            href="/invoices"
            className="p-gutter-xs rounded border border-border-subtle text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-title-md">arrow_back</span>
          </Link>
          <div>
            <div className="flex items-center gap-gutter-sm">
              <h2 className="font-mono text-headline-md text-light-on-surface">
                {invoice.invoice_number}
              </h2>
              <Badge variant={getBadgeVariant(invoice.status)}>{invoice.status}</Badge>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Issued {invoice.invoice_date} · Due {invoice.due_date || 'On Receipt'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {canManageInvoices && invoice.status === 'draft' && (
            <button
              type="button"
              onClick={handleIssueDraft}
              className="px-gutter-md py-gutter-sm rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
            >
              Issue Invoice
            </button>
          )}
          {canManagePayments &&
            invoice.status !== 'draft' &&
            invoice.status !== 'paid' &&
            invoice.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/payments?action=record&invoiceId=${invoice.id}&partyId=${invoice.party_id}`
                  )
                }
                className="px-gutter-md py-gutter-sm rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
              >
                Record Payment
              </button>
            )}
          <button
            type="button"
            onClick={() =>
              void downloadInvoicePDF(invoice, workspace.company!, workspace.settings)
            }
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
          >
            Download PDF
          </button>
          {canManageInvoices && invoice.status !== 'cancelled' && invoice.paid_amount === 0 && (
            <button
              type="button"
              onClick={() => setCancelOpen(true)}
              className="px-gutter-md py-gutter-sm rounded border border-danger text-danger font-label text-label-md hover:bg-danger-container"
            >
              Cancel Invoice
            </button>
          )}
        </div>
      </div>

      {/* Tax Invoice Sheet */}
      <div className="bg-light-surface-container-lowest border border-border-strong rounded p-gutter-xl flex flex-col gap-gutter-lg">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-md border-b border-border-strong pb-gutter-md">
          <div>
            <span className="font-label text-label-sm uppercase text-light-primary">
              {invoice.status === 'draft'
                ? 'Draft Invoice'
                : invoice.status === 'cancelled'
                ? 'Cancelled Invoice'
                : 'Tax Invoice'}
            </span>
            <h3 className="font-headline text-headline-md text-light-on-surface">
              {workspace.company.name}
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {workspace.company.address}
              {workspace.company.city ? `, ${workspace.company.city}` : ''}{' '}
              {workspace.company.pincode}
            </p>
            <span className="font-mono text-mono-sm text-light-on-surface">
              GSTIN: {workspace.company.gstin || 'Unregistered'} · State:{' '}
              {getStateWithCode(workspace.company.state)}
            </span>
          </div>
          <div className="sm:text-right font-body text-body-sm text-light-on-surface-variant">
            <div className="font-mono text-mono-lg text-light-on-surface">
              {invoice.invoice_number}
            </div>
            <div>Date: {invoice.invoice_date}</div>
            <div>Due: {invoice.due_date || 'On Receipt'}</div>
            <div>Place of Supply: {getStateWithCode(invoice.place_of_supply)}</div>
          </div>
        </div>

        <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
            Billed To
          </span>
          <span className="font-title text-title-sm text-light-on-surface block">
            {invoice.party?.name}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            GSTIN: {invoice.party?.gstin || 'URP'} · {invoice.party?.state}
          </span>
        </div>

        <div className="w-full overflow-x-auto border border-border-subtle rounded">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-border-subtle">
              <tr>
                <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                  Item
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
              {(invoice.items || []).map((li, i) => (
                <tr key={li.id || i}>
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
                    {formatCurrency(li.cgst_amount + li.sgst_amount + li.igst_amount)} ({li.gst_rate}
                    %)
                  </td>
                  <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {formatCurrency(li.total_amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Amount in Words
            </span>
            <p className="font-title text-title-sm text-light-on-surface">
              {numberToWordsINR(invoice.grand_total)}
            </p>
            {invoice.notes && (
              <p className="font-body text-body-sm text-light-on-surface-variant mt-gutter-xs">
                Notes: {invoice.notes}
              </p>
            )}
            {invoice.terms && (
              <p className="font-body text-body-sm text-light-on-surface-variant mt-gutter-xs">
                Terms: {invoice.terms}
              </p>
            )}
          </div>
          <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs font-mono text-mono-sm">
            {(invoice.discount_total || 0) > 0 && (
              <div className="flex justify-between text-success">
                <span>Discount</span>
                <span>-{formatCurrency(invoice.discount_total)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Taxable Subtotal</span>
              <span>{formatCurrency(invoice.subtotal)}</span>
            </div>
            {invoice.is_interstate ? (
              <div className="flex justify-between">
                <span>IGST</span>
                <span>{formatCurrency(invoice.igst_amount)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span>CGST</span>
                  <span>{formatCurrency(invoice.cgst_amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>SGST</span>
                  <span>{formatCurrency(invoice.sgst_amount)}</span>
                </div>
              </>
            )}
            {Math.abs(invoice.round_off || 0) > 0.001 && (
              <div className="flex justify-between">
                <span>Round Off</span>
                <span>
                  {invoice.round_off > 0 ? '+' : ''}
                  {formatCurrency(invoice.round_off)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-border-strong pt-gutter-xs font-title text-title-md text-light-primary">
              <span>Grand Total</span>
              <span>{formatCurrency(invoice.grand_total)}</span>
            </div>
            <div className="flex justify-between text-success">
              <span>Paid</span>
              <span>{formatCurrency(invoice.paid_amount)}</span>
            </div>
            <div className="flex justify-between text-danger">
              <span>Balance Due</span>
              <span>{formatCurrency(balanceDue)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Linked Payments */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded overflow-hidden print:hidden">
        <header className="px-gutter-lg py-gutter-md border-b border-border-subtle bg-light-surface-container-low">
          <h3 className="font-headline text-headline-sm text-light-on-surface">
            Payment Receipts ({payments.length})
          </h3>
        </header>
        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-border-subtle">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant">
                  TXN ID
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant">
                  Date
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant">
                  Mode
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant">
                  Reference
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant">
                  Status
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {payments.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No payments recorded for this invoice yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">
                      {p.transaction_number}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm">
                      {p.payment_date}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm uppercase">
                      {p.payment_mode.replace('_', ' ')}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm">
                      {p.reference_no || '—'}
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <Badge variant={p.status === 'completed' ? 'success' : 'warning'}>
                        {p.status}
                      </Badge>
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-success">
                      {formatCurrency(p.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        isOpen={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancel}
        title={`Cancel ${invoice.invoice_number}`}
        message="This will void the invoice and restore deducted stock quantities back to inventory."
        confirmLabel="Cancel Invoice"
        variant="danger"
        requireReason
        reasonLabel="Cancellation Reason"
      />
    </div>
  );
}

export default function InvoiceDetailPage() {
  return (
    <AppLayout>
      <InvoiceDetailContent />
    </AppLayout>
  );
}
