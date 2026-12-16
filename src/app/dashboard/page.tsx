'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { DashboardMetrics, InvoiceStatus } from '@/types/database';
import { formatCurrency } from '@/lib/gst';
import { hasPermission } from '@/lib/rbac';
import { Badge, BadgeVariant } from '@/components/ui/Badge';
import { KpiCard } from '@/components/ui/KpiCard';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getInvoiceBadge(status: InvoiceStatus): { variant: BadgeVariant; label: string } {
  switch (status) {
    case 'paid':
      return { variant: 'success', label: 'Paid' };
    case 'partial':
      return { variant: 'warning', label: 'Partial' };
    case 'overdue':
    case 'unpaid':
      return { variant: 'danger', label: status === 'overdue' ? 'Overdue' : 'Unpaid' };
    case 'draft':
      return { variant: 'default', label: 'Draft' };
    case 'cancelled':
      return { variant: 'default', label: 'Cancelled' };
    default:
      return { variant: 'default', label: status };
  }
}

function DashboardContent() {
  const { workspace } = useWorkspace();
  const role = workspace?.profile?.role;
  const canManageInvoices = hasPermission(role, 'manage_invoices');
  const canManageInventory = hasPermission(role, 'manage_inventory');
  const canManageParties = hasPermission(role, 'manage_parties');
  const canManagePayments = hasPermission(role, 'manage_payments');
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await DataService.getDashboardMetrics();
      setMetrics(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (loading) {
    return (
      <div className="py-20 text-center font-body text-body-md text-light-on-surface-variant">
        Loading real-time business overview from PostgreSQL...
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div className="bg-light-surface-container-lowest border border-border-strong rounded p-gutter-lg flex flex-col gap-gutter-sm">
        <span className="font-title text-title-md text-danger">Unable to load dashboard</span>
        <p className="font-body text-body-sm text-light-on-surface-variant">{error}</p>
        <div>
          <button
            type="button"
            onClick={loadMetrics}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const totalMov = metrics.stockIn7Days + metrics.stockOut7Days;
  const inWidthPct = totalMov > 0 ? Math.min(100, Math.round((metrics.stockIn7Days / totalMov) * 100)) : 0;
  const outWidthPct = totalMov > 0 ? Math.min(100, Math.round((metrics.stockOut7Days / totalMov) * 100)) : 0;
  const net7Days = metrics.stockIn7Days - metrics.stockOut7Days;
  const stockedCount = Math.max(0, metrics.totalItemsCount - metrics.outOfStockCount);
  const stockedPct =
    metrics.totalItemsCount > 0
      ? Math.round((stockedCount / metrics.totalItemsCount) * 1000) / 10
      : 100;

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Welcome Section */}
      <section
        aria-label="Business Welcome Summary"
        className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              {getGreeting()}, {workspace?.profile?.full_name?.split(' ')[0] || 'Team'}
            </h2>
            <span className="font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low border border-border-subtle text-light-on-surface-variant">
              {todayFormatted}
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            <span className="font-title text-light-on-surface">
              {workspace?.company?.name || 'Your Business'}
            </span>{' '}
            — {metrics.issuedInvoiceCount} issued GST invoices,{' '}
            {metrics.lowStockItems.length} item{metrics.lowStockItems.length === 1 ? '' : 's'} at or
            below reorder threshold.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
          {canManageInvoices && (
            <Link
              href="/invoices?tab=create"
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded border border-light-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change ease-state-change"
            >
              Create Invoice
            </Link>
          )}
          {canManageInventory && (
            <Link
              href="/items?action=stock-in"
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-surface-container-lowest text-light-on-surface rounded border border-border-strong font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              Stock In
            </Link>
          )}
          {canManagePayments && (
            <Link
              href="/payments?action=record"
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-surface-container-lowest text-light-on-surface rounded border border-border-strong font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              Record Payment
            </Link>
          )}
          {!canManageInvoices && !canManageInventory && !canManagePayments && (
            <Link
              href="/reports"
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-surface-container-lowest text-light-on-surface rounded border border-border-strong font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
            >
              View Reports
            </Link>
          )}
        </div>
      </section>

      {/* 4 Core KPI Cards */}
      <section
        aria-label="Business Key Performance Indicators"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch"
      >
        <KpiCard
          label="Total Stock Value"
          value={formatCurrency(metrics.totalStockValue)}
          subtext={`${metrics.totalItemsCount} active SKUs`}
          badgeText={`${stockedPct}% stocked`}
          badgeTone="success"
          icon="inventory_2"
          iconTone="primary"
        />
        <KpiCard
          label="Total Sales"
          value={formatCurrency(metrics.totalSales)}
          subtext={`${metrics.issuedInvoiceCount} GST invoices`}
          badgeText="Issued"
          badgeTone="success"
          icon="trending_up"
          iconTone="success"
        />
        <KpiCard
          label="Outstanding Receivables"
          value={formatCurrency(metrics.totalOutstandingReceivables)}
          subtext={`${metrics.openCustomerInvoicesCount} buyer invoices open`}
          badgeText={
            metrics.overdueReceivables > 0
              ? `${formatCurrency(metrics.overdueReceivables)} overdue`
              : 'On schedule'
          }
          badgeTone={metrics.overdueReceivables > 0 ? 'warning' : 'success'}
          icon="call_received"
          iconTone="warning"
        />
        <KpiCard
          label="Outstanding Payables"
          value={formatCurrency(metrics.totalOutstandingPayables)}
          subtext={`${metrics.suppliersWithPayablesCount} supplier accounts due`}
          badgeText={metrics.totalOutstandingPayables > 0 ? 'Payable' : 'Settled'}
          badgeTone={metrics.totalOutstandingPayables > 0 ? 'danger' : 'success'}
          icon="call_made"
          iconTone="danger"
        />
      </section>

      {/* Row 1: Inventory Overview (7 cols) + Quick Actions (5 cols) */}
      <section
        aria-label="Inventory Overview and Quick Actions"
        className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch"
      >
        <article className="lg:col-span-7 bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between border-b border-border-subtle pb-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Inventory Overview
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Live SKU availability and 7-day warehouse movement
              </p>
            </div>
            <span className="font-label text-label-sm uppercase px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low border border-border-subtle text-light-on-surface-variant">
              PostgreSQL Live
            </span>
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md uppercase text-light-on-surface-variant">
                Total Items
              </span>
              <span className="font-headline text-headline-lg text-light-on-surface tabular-nums">
                {metrics.totalItemsCount}
              </span>
              <span className="font-body text-body-sm text-success">{stockedPct}% stocked</span>
            </div>

            <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md uppercase text-light-on-surface-variant">
                Low Stock Items
              </span>
              <span className="font-headline text-headline-lg text-warning tabular-nums">
                {metrics.lowStockCount}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Below reorder point
              </span>
            </div>

            <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md uppercase text-light-on-surface-variant">
                Out of Stock Items
              </span>
              <span className="font-headline text-headline-lg text-danger tabular-nums">
                {metrics.outOfStockCount}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Zero available units
              </span>
            </div>
          </div>

          <div className="pt-gutter-sm border-t border-border-subtle flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="font-title text-title-sm text-light-on-surface">
                7-Day Inventory Movement Summary
              </span>
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  net7Days >= 0 ? 'text-success' : 'text-danger'
                }`}
              >
                Net {net7Days >= 0 ? `+${net7Days}` : net7Days} units
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Stock In (GRN Receipts)
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    +{metrics.stockIn7Days} units
                  </span>
                </div>
                <div className="w-full h-2 bg-light-surface-container rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-light-secondary transition-all"
                    style={{ width: `${inWidthPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Stock Out (Dispatched)
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    -{metrics.stockOut7Days} units
                  </span>
                </div>
                <div className="w-full h-2 bg-light-surface-container rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-light-primary transition-all"
                    style={{ width: `${outWidthPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </article>

        {/* Quick Actions (5 cols) */}
        <article className="lg:col-span-5 bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between border-b border-border-subtle pb-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">Quick Actions</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Direct shortcuts for billing and floor operations
              </p>
            </div>
          </header>

          <div className="grid grid-cols-2 gap-gutter-sm flex-1">
            {canManageInvoices && (
              <Link
                href="/invoices?tab=create"
                className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex items-center gap-gutter-sm hover:border-light-primary hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md text-light-primary shrink-0">
                  receipt_long
                </span>
                <div className="min-w-0">
                  <h3 className="font-title text-title-sm text-light-on-surface">Create Invoice</h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                    GST tax billing
                  </p>
                </div>
              </Link>
            )}

            {canManageInventory && (
              <>
                <Link
                  href="/items?action=add"
                  className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex items-center gap-gutter-sm hover:border-light-primary hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
                >
                  <span className="material-symbols-outlined text-title-md text-light-primary shrink-0">
                    add_box
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-title text-title-sm text-light-on-surface">Add Item</h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      New SKU &amp; HSN
                    </p>
                  </div>
                </Link>

                <Link
                  href="/items?action=stock-in"
                  className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex items-center gap-gutter-sm hover:border-light-secondary hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
                >
                  <span className="material-symbols-outlined text-title-md text-light-secondary shrink-0">
                    south_west
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-title text-title-sm text-light-on-surface">Stock In</h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      Receive GRN
                    </p>
                  </div>
                </Link>

                <Link
                  href="/items?action=stock-out"
                  className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex items-center gap-gutter-sm hover:border-light-primary hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
                >
                  <span className="material-symbols-outlined text-title-md text-light-primary shrink-0">
                    north_east
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-title text-title-sm text-light-on-surface">Stock Out</h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      Issue / Dispatch
                    </p>
                  </div>
                </Link>
              </>
            )}

            {canManageParties && (
              <Link
                href="/parties?action=add"
                className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex items-center gap-gutter-sm hover:border-light-primary hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md text-light-on-surface shrink-0">
                  person_add
                </span>
                <div className="min-w-0">
                  <h3 className="font-title text-title-sm text-light-on-surface">Add Party</h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                    Customer / Supplier
                  </p>
                </div>
              </Link>
            )}

            {canManagePayments && (
              <Link
                href="/payments?action=record"
                className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex items-center gap-gutter-sm hover:border-light-secondary hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md text-light-secondary shrink-0">
                  payments
                </span>
                <div className="min-w-0">
                  <h3 className="font-title text-title-sm text-light-on-surface">Record Payment</h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                    NEFT / RTGS / UPI
                  </p>
                </div>
              </Link>
            )}

            <Link
              href="/reports"
              className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex items-center gap-gutter-sm hover:border-light-primary hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
            >
              <span className="material-symbols-outlined text-title-md text-light-on-surface shrink-0">
                analytics
              </span>
              <div className="min-w-0">
                <h3 className="font-title text-title-sm text-light-on-surface">GST Reports</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                  Sales &amp; filings
                </p>
              </div>
            </Link>

            <Link
              href="/invoices"
              className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex items-center gap-gutter-sm hover:border-light-primary hover:bg-light-surface-container transition-colors duration-state-change ease-state-change"
            >
              <span className="material-symbols-outlined text-title-md text-light-on-surface shrink-0">
                description
              </span>
              <div className="min-w-0">
                <h3 className="font-title text-title-sm text-light-on-surface">All Invoices</h3>
                <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                  Browse &amp; PDF
                </p>
              </div>
            </Link>
          </div>
        </article>
      </section>

      {/* Row 2: Recent GST Invoices (8 cols) + Low Stock Alerts (4 cols) */}
      <section
        aria-label="Recent Invoices and Low Stock Alerts"
        className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md items-stretch"
      >
        <article className="xl:col-span-8 bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col">
          <header className="px-gutter-lg py-gutter-md border-b border-border-subtle flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Recent GST Invoices
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Latest B2B tax invoices and settlement status
              </p>
            </div>
            <Link
              href="/invoices"
              className="font-label text-label-md text-light-primary hover:underline"
            >
              View all invoices
            </Link>
          </header>

          <div className="w-full overflow-x-auto flex-1">
            <table className="w-full border-collapse text-left">
              <thead className="bg-light-surface-container-low border-b border-border-subtle">
                <tr>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                    Invoice #
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                    Customer
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                    Date
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                    Total Amount
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                    Paid Amount
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {metrics.recentInvoices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                    >
                      No invoices issued yet. Create your first GST tax invoice.
                    </td>
                  </tr>
                ) : (
                  metrics.recentInvoices.map((inv) => {
                    const badge = getInvoiceBadge(inv.status);
                    return (
                      <tr
                        key={inv.id}
                        className="hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
                      >
                        <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                          <Link
                            href={`/invoices/${inv.id}`}
                            className="font-mono text-mono-sm text-light-primary hover:underline"
                          >
                            {inv.invoice_number}
                          </Link>
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface">
                          {inv.party?.name || 'Customer'}
                        </td>
                        <td className="px-gutter-md py-gutter-sm whitespace-nowrap font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {inv.invoice_date}
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {formatCurrency(inv.grand_total)}
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {formatCurrency(inv.paid_amount)}
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="xl:col-span-4 bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col">
          <header className="px-gutter-lg py-gutter-md border-b border-border-subtle flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Low Stock Alerts
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Items requiring immediate replenishment
              </p>
            </div>
            <span className="font-label text-label-sm uppercase px-gutter-sm py-gutter-xs rounded-sm bg-danger-container text-on-danger-container">
              {metrics.lowStockItems.length} Critical
            </span>
          </header>

          <div className="divide-y divide-border-subtle flex-1">
            {metrics.lowStockItems.length === 0 ? (
              <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
                All inventory items are above reorder thresholds.
              </div>
            ) : (
              metrics.lowStockItems.slice(0, 6).map((item) => {
                const isOut = item.current_stock_qty <= 0;
                return (
                  <div
                    key={item.id}
                    className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="flex flex-col gap-gutter-xs min-w-0">
                      <span className="font-title text-title-sm text-light-on-surface truncate">
                        {item.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {item.sku}
                        </span>
                        <span
                          className={`font-body text-body-sm tabular-nums ${
                            isOut ? 'text-danger' : 'text-warning'
                          }`}
                        >
                          {item.current_stock_qty} {item.unit_of_measure} / Min{' '}
                          {item.reorder_threshold} {item.unit_of_measure}
                        </span>
                      </div>
                    </div>
                    <Link
                      href={`/items?action=stock-in&itemId=${encodeURIComponent(item.id)}`}
                      className={`shrink-0 inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border font-label text-label-md transition-colors ${
                        isOut
                          ? 'border-light-primary bg-light-primary text-light-on-primary hover:bg-light-primary-container'
                          : 'border-border-strong bg-light-surface-container-low text-light-on-surface hover:border-light-primary hover:bg-light-surface-container'
                      }`}
                    >
                      Stock In
                    </Link>
                  </div>
                );
              })
            )}
          </div>
        </article>
      </section>

      {/* Row 3: Recent Transactions */}
      <section
        aria-label="Recent Transactions"
        className="bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col"
      >
        <header className="px-gutter-lg py-gutter-md border-b border-border-subtle flex items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Recent Transactions
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Chronological ledger of party settlements, supplier payouts, and stock receipts
            </p>
          </div>
          <Link
            href="/payments"
            className="font-label text-label-md text-light-primary hover:underline"
          >
            Full ledger
          </Link>
        </header>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-border-subtle">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Transaction Description
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Customer / Supplier
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Date
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                  Amount
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Transaction Type
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {metrics.recentTransactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No transactions recorded yet.
                  </td>
                </tr>
              ) : (
                metrics.recentTransactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
                  >
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface">
                      {tx.description}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface">
                      {tx.partyOrItem}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                      {tx.date}
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-right whitespace-nowrap">
                      <span
                        className={`font-mono text-mono-sm tabular-nums ${
                          tx.kind === 'payment_in'
                            ? 'text-success'
                            : tx.kind === 'payment_out'
                            ? 'text-danger'
                            : 'text-light-on-surface'
                        }`}
                      >
                        {tx.kind === 'payment_in'
                          ? `+${formatCurrency(tx.amount)}`
                          : tx.kind === 'payment_out'
                          ? `-${formatCurrency(tx.amount)}`
                          : formatCurrency(tx.amount)}
                      </span>
                    </td>
                    <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                      {tx.kind === 'payment_in' ? (
                        <Badge variant="success">Payment In</Badge>
                      ) : tx.kind === 'payment_out' ? (
                        <Badge variant="danger">Payment Out</Badge>
                      ) : (
                        <Badge variant="default">Stock In</Badge>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppLayout>
      <DashboardContent />
    </AppLayout>
  );
}
