'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { DataService, ReportsResult } from '@/lib/storage';
import { formatCurrency } from '@/lib/gst';
import { exportJsonFile, exportReportPDF, exportToExcelWorkbook } from '@/lib/export';
import { Badge } from '@/components/ui/Badge';
import { KpiCard } from '@/components/ui/KpiCard';

type PeriodKey = 'month' | 'today' | 'week' | 'year' | 'all' | 'custom';

function computeDateRange(period: PeriodKey, customFrom: string, customTo: string) {
  const today = new Date();
  const toStr = today.toISOString().split('T')[0];

  if (period === 'today') return { from: toStr, to: toStr };
  if (period === 'week') {
    const d = new Date(today);
    d.setDate(d.getDate() - 7);
    return { from: d.toISOString().split('T')[0], to: toStr };
  }
  if (period === 'month') {
    return { from: `${toStr.slice(0, 7)}-01`, to: toStr };
  }
  if (period === 'year') {
    const month = today.getMonth() + 1;
    const fyYear = month >= 4 ? today.getFullYear() : today.getFullYear() - 1;
    return { from: `${fyYear}-04-01`, to: toStr };
  }
  if (period === 'custom') {
    return { from: customFrom || undefined, to: customTo || undefined };
  }
  return { from: undefined, to: undefined };
}

function ReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { workspace } = useWorkspace();
  const [period, setPeriod] = useState<PeriodKey>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const urlTab = searchParams.get('tab');
  const resolvedTab: 'sales' | 'inventory' | 'financial' | 'gst' =
    urlTab === 'inventory' || urlTab === 'financial' || urlTab === 'gst' ? urlTab : 'sales';
  const [activeTab, setActiveTab] = useState<'sales' | 'inventory' | 'financial' | 'gst'>(resolvedTab);
  const [data, setData] = useState<ReportsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const param = searchParams.get('tab');
    const next: 'sales' | 'inventory' | 'financial' | 'gst' =
      param === 'inventory' || param === 'financial' || param === 'gst' ? param : 'sales';
    setActiveTab(next);
  }, [searchParams]);

  const handleTabChange = (next: 'sales' | 'inventory' | 'financial' | 'gst') => {
    setActiveTab(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'sales') params.delete('tab');
    else params.set('tab', next);
    const qs = params.toString();
    router.push(qs ? `/reports?${qs}` : '/reports', { scroll: false });
  };

  const range = useMemo(
    () => computeDateRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await DataService.getReportsData(range.from, range.to);
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExportExcel = () => {
    if (!data) return;
    exportToExcelWorkbook(`StockFlow-Reports-${new Date().toISOString().split('T')[0]}.xls`, [
      {
        name: 'Sales Summary',
        headers: ['Month', 'Invoices', 'Total Sales (INR)', 'Growth %'],
        rows: data.monthlySales.map((m) => [
          m.label,
          m.invoices,
          m.sales,
          m.growthPct !== null ? `${m.growthPct}%` : '-',
        ]),
      },
      {
        name: 'Inventory Valuation',
        headers: ['Item Name', 'SKU', 'Category', 'Available Qty', 'Sold Qty', 'Turnover', 'Valuation (INR)', 'Velocity'],
        rows: data.itemVelocities.map((v) => [
          v.name,
          v.sku,
          v.category,
          v.stockQty,
          v.soldQty,
          v.turnover,
          v.valuation,
          v.velocity,
        ]),
      },
      {
        name: 'Customer Outstanding',
        headers: ['Customer', 'GSTIN', 'State', 'Receivable Balance (INR)'],
        rows: data.customerOutstandings.map((c) => [
          c.name,
          c.gstin || 'URP',
          c.state,
          c.outstanding_balance || 0,
        ]),
      },
      {
        name: 'Supplier Outstanding',
        headers: ['Supplier', 'GSTIN', 'State', 'Payable Balance (INR)'],
        rows: data.supplierOutstandings.map((s) => [
          s.name,
          s.gstin || 'URP',
          s.state,
          s.outstanding_balance || 0,
        ]),
      },
      {
        name: 'GST Summary',
        headers: ['GST Slab %', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
        rows: data.gstBySlab.map((g) => [
          `${g.gstRate}%`,
          g.taxable,
          g.cgst,
          g.sgst,
          g.igst,
          g.totalTax,
        ]),
      },
      {
        name: 'GSTR-1 B2B',
        headers: ['Invoice #', 'Date', 'Customer Name', 'Buyer GSTIN', 'POS', 'Supply Type', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Invoice Value'],
        rows: data.gstr1.b2b.map((b) => [
          b.invoiceNumber,
          b.invoiceDate,
          b.customerName,
          b.customerGstin,
          `${b.posCode}-${b.placeOfSupply}`,
          b.isInterstate ? 'Inter-State' : 'Intra-State',
          b.taxableValue,
          b.cgst,
          b.sgst,
          b.igst,
          b.invoiceValue,
        ]),
      },
      {
        name: 'GSTR-1 B2CL',
        headers: ['Invoice #', 'Date', 'Customer Name', 'POS', 'Taxable Value', 'IGST', 'Invoice Value'],
        rows: data.gstr1.b2cl.map((b) => [
          b.invoiceNumber,
          b.invoiceDate,
          b.customerName,
          `${b.posCode}-${b.placeOfSupply}`,
          b.taxableValue,
          b.igst,
          b.invoiceValue,
        ]),
      },
      {
        name: 'GSTR-1 B2CS',
        headers: ['Supply Type', 'POS', 'GST Rate %', 'Invoices', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
        rows: data.gstr1.b2cs.map((s) => [
          s.supplyType,
          `${s.posCode}-${s.placeOfSupply}`,
          `${s.gstRate}%`,
          s.invoiceCount,
          s.taxableValue,
          s.cgst,
          s.sgst,
          s.igst,
          s.totalTax,
        ]),
      },
      {
        name: 'GSTR-1 HSN',
        headers: ['HSN Code', 'Description', 'UQC', 'GST Rate %', 'Total Qty', 'Total Value', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
        rows: data.gstr1.hsnSummary.map((h) => [
          h.hsnCode,
          h.description,
          h.uqc,
          `${h.gstRate}%`,
          h.totalQty,
          h.totalValue,
          h.taxableValue,
          h.cgst,
          h.sgst,
          h.igst,
          h.totalTax,
        ]),
      },
    ]);
  };

  const handleExportGstr1Json = () => {
    if (!data) return;
    exportJsonFile(
      `GSTR1-${data.gstr1.metadata.filingPeriod || 'export'}.json`,
      data.gstr1.jsonPayload
    );
  };

  const handleExportPdf = () => {
    if (!data || !workspace?.company) return;
    const periodLabel = range.from ? `${range.from} to ${range.to || 'Today'}` : 'All Time';
    exportReportPDF(
      'Business & GST Analytics Report',
      periodLabel,
      workspace.company.name,
      [
        {
          title: 'Monthly Sales Breakdown',
          headers: ['Month', 'Invoices', 'Sales (INR)', 'Growth'],
          rows: data.monthlySales.map((m) => [
            m.label,
            m.invoices,
            m.sales.toFixed(2),
            m.growthPct !== null ? `${m.growthPct}%` : '-',
          ]),
        },
        {
          title: 'Inventory Valuation',
          headers: ['SKU', 'Item', 'Stock', 'Valuation (INR)', 'Velocity'],
          rows: data.itemVelocities.slice(0, 20).map((v) => [
            v.sku,
            v.name,
            v.stockQty,
            v.valuation.toFixed(2),
            v.velocity,
          ]),
        },
        {
          title: 'GST Summary by Slab',
          headers: ['Slab', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total Tax'],
          rows: data.gstBySlab.map((g) => [
            `${g.gstRate}%`,
            g.taxable.toFixed(2),
            g.cgst.toFixed(2),
            g.sgst.toFixed(2),
            g.igst.toFixed(2),
            g.totalTax.toFixed(2),
          ]),
        },
        {
          title: 'GSTR-1 B2B Invoices (Table 4A)',
          headers: ['Invoice #', 'Date', 'Buyer GSTIN', 'POS', 'Taxable', 'Total Tax', 'Total'],
          rows: data.gstr1.b2b.map((b) => [
            b.invoiceNumber,
            b.invoiceDate,
            b.customerGstin,
            `${b.posCode}-${b.placeOfSupply}`,
            b.taxableValue.toFixed(2),
            b.totalTax.toFixed(2),
            b.invoiceValue.toFixed(2),
          ]),
        },
        {
          title: 'GSTR-1 HSN Summary (Table 12)',
          headers: ['HSN', 'UQC', 'Rate %', 'Qty', 'Taxable', 'Total Tax', 'Total Value'],
          rows: data.gstr1.hsnSummary.map((h) => [
            h.hsnCode,
            h.uqc,
            `${h.gstRate}%`,
            h.totalQty,
            h.taxableValue.toFixed(2),
            h.totalTax.toFixed(2),
            h.totalValue.toFixed(2),
          ]),
        },
      ],
      `StockFlow-Report-${new Date().toISOString().split('T')[0]}.pdf`
    );
  };

  const maxChartSales = useMemo(() => {
    if (!data || data.monthlySales.length === 0) return 100;
    return Math.max(...data.monthlySales.map((m) => m.sales), 1);
  }, [data]);

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Header */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md print:hidden">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              Reports &amp; Analytics
            </h2>
            <span className="font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low border border-border-subtle text-light-on-surface-variant">
              PostgreSQL Live
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            Understand sales, inventory valuation, party outstandings, cashflow, and GST returns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
          <select
            aria-label="Report period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as PeriodKey)}
            className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-sm text-body-sm font-body text-light-on-surface"
          >
            <option value="all">All Time</option>
            <option value="month">This Month</option>
            <option value="today">Today</option>
            <option value="week">Last 7 Days</option>
            <option value="year">This Financial Year</option>
            <option value="custom">Custom Range</option>
          </select>

          {period === 'custom' && (
            <div className="flex items-center gap-gutter-xs">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-xs text-body-sm"
              />
              <span className="text-body-sm">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-light-surface-container-low border border-border-strong rounded px-gutter-sm py-gutter-xs text-body-sm"
              />
            </div>
          )}

          <button
            type="button"
            disabled={loading || !data}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-sm text-light-primary">
              picture_as_pdf
            </span>
            <span>Export PDF</span>
          </button>

          <button
            type="button"
            disabled={loading || !data}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-sm text-light-secondary">
              table_view
            </span>
            <span>Export Excel</span>
          </button>

          <button
            type="button"
            disabled={loading || !data}
            onClick={() => window.print()}
            className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-sm text-light-on-surface-variant">
              print
            </span>
            <span>Print Report</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="p-gutter-md rounded bg-danger-container text-on-danger-container font-body text-body-sm">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="py-20 text-center font-body text-body-md text-light-on-surface-variant">
          Generating reports from PostgreSQL...
        </div>
      ) : (
        <>
          {/* 4 Overview Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch">
            <KpiCard
              label="Total Sales"
              value={formatCurrency(data.totalSales)}
              subtext={`${data.invoiceCount} GST invoices`}
              badgeText="Invoiced"
              badgeTone="success"
              icon="trending_up"
              iconTone="success"
            />
            <KpiCard
              label="Total Purchases (GRN)"
              value={formatCurrency(data.totalPurchases)}
              subtext="Stock-in receipts value"
              badgeText="Inventory In"
              badgeTone="neutral"
              icon="shopping_cart"
              iconTone="primary"
            />
            <KpiCard
              label="Gross Profit"
              value={formatCurrency(data.grossProfit)}
              subtext={`${data.grossMarginPct}% gross margin`}
              badgeText={data.grossProfit >= 0 ? 'Profit' : 'Loss'}
              badgeTone={data.grossProfit >= 0 ? 'success' : 'danger'}
              icon="account_balance"
              iconTone="success"
              valueTone={data.grossProfit >= 0 ? 'success' : 'danger'}
            />
            <KpiCard
              label="Outstanding Receivables"
              value={formatCurrency(data.outstandingReceivables)}
              subtext={`${data.customerOutstandings.length} customer accounts`}
              badgeText={data.outstandingReceivables > 0 ? 'Pending' : 'Settled'}
              badgeTone={data.outstandingReceivables > 0 ? 'warning' : 'success'}
              icon="call_received"
              iconTone="warning"
              valueTone={data.outstandingReceivables > 0 ? 'warning' : 'default'}
            />
          </section>

          {/* Report Tabs */}
          <section className="bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col">
            <div
              role="tablist"
              aria-label="Report Categories"
              className="px-gutter-lg pt-gutter-sm border-b border-border-subtle flex flex-wrap items-center gap-gutter-md bg-light-surface-container-low print:hidden"
            >
              {(
                [
                  { id: 'sales', label: 'Sales Reports' },
                  { id: 'inventory', label: 'Inventory Reports' },
                  { id: 'financial', label: 'Financial Reports' },
                  { id: 'gst', label: 'GST Reports' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={activeTab === tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  className={`pb-gutter-sm pt-gutter-xs border-b-2 font-label text-label-lg ${
                    activeTab === tab.id
                      ? 'border-light-primary text-light-primary'
                      : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* TAB 1: SALES REPORTS */}
            {activeTab === 'sales' && (
              <div className="p-gutter-lg flex flex-col gap-gutter-lg">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
                  <article className="lg:col-span-7 bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-md">
                    <header className="flex items-center justify-between border-b border-border-subtle pb-gutter-sm">
                      <div>
                        <h3 className="font-headline text-headline-sm text-light-on-surface">
                          Sales Over Time
                        </h3>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Monthly invoiced revenue from PostgreSQL
                        </p>
                      </div>
                      <span className="font-label text-label-sm text-light-primary">
                        ● Sales ({data.invoiceCount} invoices)
                      </span>
                    </header>

                    {data.monthlySales.length === 0 ? (
                      <div className="py-12 text-center font-body text-body-sm text-light-on-surface-variant">
                        No sales data in selected period.
                      </div>
                    ) : (
                      <div className="w-full overflow-x-auto">
                        <svg viewBox="0 0 640 210" className="w-full h-52" role="img">
                          <line x1="56" y1="25" x2="610" y2="25" stroke="#E3E2DF" strokeWidth="1" />
                          <line x1="56" y1="70" x2="610" y2="70" stroke="#E3E2DF" strokeWidth="1" />
                          <line x1="56" y1="115" x2="610" y2="115" stroke="#E3E2DF" strokeWidth="1" />
                          <line x1="56" y1="160" x2="610" y2="160" stroke="#C7C6C4" strokeWidth="1" />
                          <text x="4" y="29" fill="#57423D" fontSize="10" fontFamily="monospace">
                            {formatCurrency(maxChartSales)}
                          </text>
                          <text x="4" y="164" fill="#57423D" fontSize="10" fontFamily="monospace">
                            ₹0
                          </text>
                          {(() => {
                            const pts = data.monthlySales.map((m, idx) => {
                              const x =
                                data.monthlySales.length === 1
                                  ? 330
                                  : 80 + (idx * 500) / (data.monthlySales.length - 1);
                              const y = 160 - (m.sales / maxChartSales) * 130;
                              return { x, y, label: m.label.split(' ')[0] };
                            });
                            return (
                              <>
                                {pts.length > 1 && (
                                  <polyline
                                    fill="none"
                                    stroke="#6C1605"
                                    strokeWidth="2.5"
                                    points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                                  />
                                )}
                                {pts.map((p, idx) => (
                                  <g key={idx}>
                                    <circle cx={p.x} cy={p.y} r="4" fill="#6C1605" />
                                    <text
                                      x={p.x - 10}
                                      y="185"
                                      fill="#57423D"
                                      fontSize="11"
                                      fontFamily="sans-serif"
                                    >
                                      {p.label}
                                    </text>
                                  </g>
                                ))}
                              </>
                            );
                          })()}
                        </svg>
                      </div>
                    )}
                  </article>

                  <article className="lg:col-span-5 bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-sm">
                    <header className="flex items-center justify-between border-b border-border-subtle pb-gutter-sm">
                      <h3 className="font-headline text-headline-sm text-light-on-surface">
                        Sales by Month
                      </h3>
                    </header>
                    <table className="w-full border-collapse text-left">
                      <thead className="border-b border-border-subtle">
                        <tr>
                          <th className="py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Month
                          </th>
                          <th className="py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Invoices
                          </th>
                          <th className="py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Sales
                          </th>
                          <th className="py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Growth
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {data.monthlySales.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-gutter-md text-center text-body-sm">
                              No monthly sales records.
                            </td>
                          </tr>
                        ) : (
                          data.monthlySales.map((m) => (
                            <tr key={m.monthKey}>
                              <td className="py-gutter-sm font-title text-title-sm">{m.label}</td>
                              <td className="py-gutter-sm text-right font-mono text-mono-sm">
                                {m.invoices}
                              </td>
                              <td className="py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(m.sales)}
                              </td>
                              <td className="py-gutter-sm text-right font-label text-label-sm">
                                {m.growthPct !== null ? `${m.growthPct}%` : '—'}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </article>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                  <article className="border border-border-subtle rounded overflow-hidden">
                    <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle flex items-center justify-between">
                      <h3 className="font-title text-title-md">Top-Selling Items</h3>
                      <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                        By Taxable Revenue
                      </span>
                    </header>
                    <table className="w-full border-collapse text-left">
                      <tbody className="divide-y divide-border-subtle">
                        {data.topItems.length === 0 ? (
                          <tr>
                            <td className="p-gutter-md text-center text-body-sm">No items sold.</td>
                          </tr>
                        ) : (
                          data.topItems.map((it) => (
                            <tr key={it.itemId}>
                              <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                                {it.name}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface-variant">
                                {it.qty} {it.unit}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(it.revenue)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </article>

                  <article className="border border-border-subtle rounded overflow-hidden">
                    <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle flex items-center justify-between">
                      <h3 className="font-title text-title-md">Top Customers</h3>
                      <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                        By Invoice Total
                      </span>
                    </header>
                    <table className="w-full border-collapse text-left">
                      <tbody className="divide-y divide-border-subtle">
                        {data.topCustomers.length === 0 ? (
                          <tr>
                            <td className="p-gutter-md text-center text-body-sm">
                              No customer invoices.
                            </td>
                          </tr>
                        ) : (
                          data.topCustomers.map((c) => (
                            <tr key={c.partyId}>
                              <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                                {c.name}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface-variant">
                                {c.invoices} invoices
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(c.revenue)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </article>
                </div>
              </div>
            )}

            {/* TAB 2: INVENTORY REPORTS */}
            {activeTab === 'inventory' && (
              <div className="p-gutter-lg flex flex-col gap-gutter-lg">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Total Stock Valuation
                    </span>
                    <span className="font-headline text-headline-lg tabular-nums">
                      {formatCurrency(data.totalStockValuation)}
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Low-Stock SKUs
                    </span>
                    <span className="font-headline text-headline-lg text-warning tabular-nums">
                      {data.lowStockCount} SKUs
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Out-of-Stock SKUs
                    </span>
                    <span className="font-headline text-headline-lg text-danger tabular-nums">
                      {data.outOfStockCount} SKUs
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Stock Movement (In / Out)
                    </span>
                    <span className="font-headline text-headline-lg text-success tabular-nums">
                      +{data.stockInCount} / -{data.stockOutCount}
                    </span>
                  </div>
                </div>

                <div className="border border-border-subtle rounded overflow-hidden">
                  <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle flex items-center justify-between">
                    <h3 className="font-title text-title-md">
                      Inventory Valuation &amp; Turnover Velocity
                    </h3>
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      className="font-label text-label-md text-light-primary hover:underline"
                    >
                      Export Excel
                    </button>
                  </header>
                  <div className="w-full overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead className="bg-light-surface-container-low border-b border-border-subtle">
                        <tr>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Item / SKU
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Category
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Available
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Turnover
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Valuation
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Velocity
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {data.itemVelocities.map((v) => (
                          <tr key={v.itemId}>
                            <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                              {v.name}{' '}
                              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                                ({v.sku})
                              </span>
                            </td>
                            <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                              {v.category}
                            </td>
                            <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                              {v.stockQty}
                            </td>
                            <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                              {v.turnover}x
                            </td>
                            <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                              {formatCurrency(v.valuation)}
                            </td>
                            <td className="px-gutter-md py-gutter-sm">
                              <Badge
                                variant={
                                  v.velocity === 'Fast-Moving'
                                    ? 'success'
                                    : v.velocity === 'Moderate'
                                    ? 'info'
                                    : 'warning'
                                }
                              >
                                {v.velocity}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: FINANCIAL REPORTS */}
            {activeTab === 'financial' && (
              <div className="p-gutter-lg flex flex-col gap-gutter-lg">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Customer Outstanding
                    </span>
                    <span className="font-headline text-headline-lg text-warning tabular-nums">
                      {formatCurrency(data.outstandingReceivables)}
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Supplier Outstanding
                    </span>
                    <span className="font-headline text-headline-lg text-danger tabular-nums">
                      {formatCurrency(data.outstandingPayables)}
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Payments Received
                    </span>
                    <span className="font-headline text-headline-lg text-success tabular-nums">
                      {formatCurrency(data.paymentsReceived)}
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Payments Made
                    </span>
                    <span className="font-headline text-headline-lg tabular-nums">
                      {formatCurrency(data.paymentsMade)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                  <div className="border border-border-subtle rounded overflow-hidden">
                    <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle">
                      <h3 className="font-title text-title-md">Customer Outstanding Balances</h3>
                    </header>
                    <table className="w-full border-collapse text-left">
                      <tbody className="divide-y divide-border-subtle">
                        {data.customerOutstandings.length === 0 ? (
                          <tr>
                            <td className="p-gutter-md text-center text-body-sm">
                              All customer accounts settled.
                            </td>
                          </tr>
                        ) : (
                          data.customerOutstandings.map((c) => (
                            <tr key={c.id}>
                              <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                                {c.name}
                              </td>
                              <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                                {c.state}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-warning">
                                {formatCurrency(c.outstanding_balance || 0)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="border border-border-subtle rounded overflow-hidden">
                    <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle">
                      <h3 className="font-title text-title-md">Supplier Outstanding Balances</h3>
                    </header>
                    <table className="w-full border-collapse text-left">
                      <tbody className="divide-y divide-border-subtle">
                        {data.supplierOutstandings.length === 0 ? (
                          <tr>
                            <td className="p-gutter-md text-center text-body-sm">
                              No supplier payables due.
                            </td>
                          </tr>
                        ) : (
                          data.supplierOutstandings.map((s) => (
                            <tr key={s.id}>
                              <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                                {s.name}
                              </td>
                              <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                                {s.state}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-danger">
                                {formatCurrency(s.outstanding_balance || 0)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: GST REPORTS */}
            {activeTab === 'gst' && (
              <div className="p-gutter-lg flex flex-col gap-gutter-lg">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-md">
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Taxable Sales
                    </span>
                    <span className="font-headline text-headline-md tabular-nums">
                      {formatCurrency(data.gstTotals.taxableSales)}
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      CGST Collected
                    </span>
                    <span className="font-headline text-headline-md tabular-nums">
                      {formatCurrency(data.gstTotals.cgst)}
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      SGST Collected
                    </span>
                    <span className="font-headline text-headline-md tabular-nums">
                      {formatCurrency(data.gstTotals.sgst)}
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      IGST Collected
                    </span>
                    <span className="font-headline text-headline-md tabular-nums">
                      {formatCurrency(data.gstTotals.igst)}
                    </span>
                  </div>
                  <div className="bg-light-surface-container-low border border-light-primary rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm uppercase text-light-primary">
                      Total GST Liability
                    </span>
                    <span className="font-headline text-headline-md text-light-primary tabular-nums">
                      {formatCurrency(data.gstTotals.totalTax)}
                    </span>
                  </div>
                </div>

                <div className="border border-border-subtle rounded overflow-hidden">
                  <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle flex flex-wrap items-center justify-between gap-gutter-sm">
                    <h3 className="font-title text-title-md">
                      GST Summary by Tax Rate (Outward Supplies)
                    </h3>
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <button
                        type="button"
                        onClick={handleExportExcel}
                        className="font-label text-label-md text-light-primary hover:underline"
                      >
                        Export GSTR-1 Excel
                      </button>
                      <button
                        type="button"
                        onClick={handleExportGstr1Json}
                        className="px-gutter-sm py-gutter-xs rounded border border-light-primary text-light-primary font-label text-label-sm hover:bg-light-surface-container"
                      >
                        Download GSTR-1 JSON
                      </button>
                    </div>
                  </header>
                  <div className="w-full overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead className="bg-light-surface-container-low border-b border-border-subtle">
                        <tr>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            GST Slab
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Taxable Value
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            CGST
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            SGST
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            IGST
                          </th>
                          <th className="px-gutter-md py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Total Tax
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {data.gstBySlab.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-gutter-md text-center text-body-sm">
                              No GST transactions in selected period.
                            </td>
                          </tr>
                        ) : (
                          data.gstBySlab.map((g) => (
                            <tr key={g.gstRate}>
                              <td className="px-gutter-md py-gutter-sm font-title text-title-sm">
                                {g.gstRate}% GST
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(g.taxable)}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(g.cgst)}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(g.sgst)}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(g.igst)}
                              </td>
                              <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface">
                                {formatCurrency(g.totalTax)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* GSTR-1 B2B (Table 4A) */}
                <div className="border border-border-subtle rounded overflow-hidden">
                  <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle flex items-center justify-between">
                    <div>
                      <h3 className="font-title text-title-md">
                        GSTR-1 Table 4A — B2B Invoices ({data.gstr1.b2b.length})
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Taxable supplies to GST-registered customers
                      </p>
                    </div>
                  </header>
                  <div className="w-full overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead className="bg-light-surface-container-low border-b border-border-subtle">
                        <tr>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Invoice #
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Date
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Buyer Name
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            GSTIN
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            POS
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Taxable
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            CGST + SGST
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            IGST
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Invoice Val
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {data.gstr1.b2b.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="p-gutter-md text-center text-body-sm">
                              No B2B invoices in selected period.
                            </td>
                          </tr>
                        ) : (
                          data.gstr1.b2b.map((inv) => (
                            <tr key={inv.invoiceId}>
                              <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm">
                                {inv.invoiceNumber}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm font-body text-body-sm tabular-nums">
                                {inv.invoiceDate}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm font-title text-title-sm">
                                {inv.customerName}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm">
                                {inv.customerGstin}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                                {inv.posCode} — {inv.placeOfSupply}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(inv.taxableValue)}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(inv.cgst + inv.sgst)}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(inv.igst)}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface">
                                {formatCurrency(inv.invoiceValue)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* GSTR-1 B2CL & B2CS */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                  <div className="border border-border-subtle rounded overflow-hidden">
                    <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle">
                      <h3 className="font-title text-title-md">
                        GSTR-1 Table 5 — B2CL ({data.gstr1.b2cl.length})
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Inter-state unregistered invoices &gt; {formatCurrency(data.gstr1.metadata.b2clThreshold)}
                      </p>
                    </header>
                    <div className="w-full overflow-x-auto">
                      <table className="w-full border-collapse text-left">
                        <thead className="bg-light-surface-container-low border-b border-border-subtle">
                          <tr>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                              Invoice #
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                              POS
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                              Taxable
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                              IGST
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                              Value
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                          {data.gstr1.b2cl.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="p-gutter-md text-center text-body-sm">
                                No B2CL invoices in selected period.
                              </td>
                            </tr>
                          ) : (
                            data.gstr1.b2cl.map((inv) => (
                              <tr key={inv.invoiceId}>
                                <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm">
                                  {inv.invoiceNumber}
                                </td>
                                <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                                  {inv.posCode} — {inv.placeOfSupply}
                                </td>
                                <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                  {formatCurrency(inv.taxableValue)}
                                </td>
                                <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                  {formatCurrency(inv.igst)}
                                </td>
                                <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                  {formatCurrency(inv.invoiceValue)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="border border-border-subtle rounded overflow-hidden">
                    <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle">
                      <h3 className="font-title text-title-md">
                        GSTR-1 Table 7 — B2CS Summary ({data.gstr1.b2cs.length})
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Consolidated unregistered supplies by state and GST rate
                      </p>
                    </header>
                    <div className="w-full overflow-x-auto">
                      <table className="w-full border-collapse text-left">
                        <thead className="bg-light-surface-container-low border-b border-border-subtle">
                          <tr>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                              Type / POS
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                              Rate
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                              Taxable
                            </th>
                            <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                              Tax
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle">
                          {data.gstr1.b2cs.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="p-gutter-md text-center text-body-sm">
                                No B2CS supplies in selected period.
                              </td>
                            </tr>
                          ) : (
                            data.gstr1.b2cs.map((row) => (
                              <tr key={`${row.supplyType}-${row.posCode}-${row.gstRate}`}>
                                <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                                  {row.supplyType} · {row.posCode} — {row.placeOfSupply} ({row.invoiceCount})
                                </td>
                                <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                  {row.gstRate}%
                                </td>
                                <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                  {formatCurrency(row.taxableValue)}
                                </td>
                                <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                  {formatCurrency(row.totalTax)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* GSTR-1 HSN Summary (Table 12) */}
                <div className="border border-border-subtle rounded overflow-hidden">
                  <header className="px-gutter-md py-gutter-sm bg-light-surface-container-low border-b border-border-subtle">
                    <h3 className="font-title text-title-md">
                      GSTR-1 Table 12 — HSN-Wise Summary ({data.gstr1.hsnSummary.length})
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Grouped outward item supplies by HSN code, UQC, and GST slab
                    </p>
                  </header>
                  <div className="w-full overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead className="bg-light-surface-container-low border-b border-border-subtle">
                        <tr>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            HSN
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant">
                            Description / UQC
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
                            CGST + SGST
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            IGST
                          </th>
                          <th className="px-gutter-sm py-gutter-xs font-label text-label-sm uppercase text-light-on-surface-variant text-right">
                            Total Value
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {data.gstr1.hsnSummary.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="p-gutter-md text-center text-body-sm">
                              No HSN line items in selected period.
                            </td>
                          </tr>
                        ) : (
                          data.gstr1.hsnSummary.map((h) => (
                            <tr key={`${h.hsnCode}-${h.uqc}-${h.gstRate}`}>
                              <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm">
                                {h.hsnCode}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                                {h.description} · <span className="font-mono text-mono-sm">{h.uqc}</span>
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {h.totalQty}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {h.gstRate}%
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(h.taxableValue)}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(h.cgst + h.sgst)}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(h.igst)}
                              </td>
                              <td className="px-gutter-sm py-gutter-sm text-right font-mono text-mono-sm">
                                {formatCurrency(h.totalValue)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* GSTR-1 Validation Warnings & Schema Readiness */}
                {(data.gstr1.warnings.length > 0 || !data.gstr1.jsonValidation.valid) && (
                  <div
                    role="alert"
                    className={`border rounded p-gutter-md flex flex-col gap-gutter-xs ${
                      !data.gstr1.jsonValidation.valid ||
                      data.gstr1.warnings.some((w) => w.severity === 'error')
                        ? 'border-danger/40 bg-danger/5 text-danger'
                        : 'border-warning/40 bg-warning/5 text-warning'
                    }`}
                  >
                    <span className="font-title text-title-sm">
                      {data.gstr1.jsonValidation.valid
                        ? `GSTR-1 Validation Notices (${data.gstr1.warnings.length})`
                        : `GSTR-1 JSON Validation Errors (${data.gstr1.jsonValidation.errors.length}) — Review Before Upload`}
                    </span>
                    <ul className="list-disc pl-gutter-md font-body text-body-sm space-y-1">
                      {data.gstr1.jsonValidation.errors.map((errMsg, idx) => (
                        <li key={`schema-err-${idx}`}>{errMsg}</li>
                      ))}
                      {data.gstr1.warnings.map((w, idx) => (
                        <li key={`warn-${w.code}-${idx}`}>{w.message}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Document Summary (Table 13) & Compliance Notes */}
                <div className="bg-light-surface-container-low border border-border-subtle rounded p-gutter-md flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <span className="font-title text-title-sm text-light-on-surface">
                      Table 13 — Document Summary ({data.gstr1.metadata.filingPeriod})
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      Issued: {data.gstr1.docSummary.totalIssued} · Cancelled: {data.gstr1.docSummary.cancelledCount} · Net Issued: {data.gstr1.docSummary.netIssued} · Drafts Excluded: {data.gstr1.docSummary.draftExcludedCount}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    <strong className="font-title text-light-on-surface">Unsupported in StockFlow:</strong>{' '}
                    {data.gstr1.metadata.unsupportedFeatures.join(' · ')}
                  </p>
                  <ul className="list-disc pl-gutter-md font-body text-body-sm text-light-on-surface-variant">
                    {data.gstr1.metadata.limitations.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div className="py-12 text-center">Loading reports...</div>}>
        <ReportsContent />
      </Suspense>
    </AppLayout>
  );
}
