import React from 'react';
import Link from 'next/link';

const LEDGER_PREVIEW_ROWS = [
  {
    ref: 'MOV-1042',
    particulars: 'MS Cold Rolled Coil 2mm',
    metric: '+250 KG',
    status: 'Verified',
    badgeClass: 'bg-success-container text-on-success-container',
  },
  {
    ref: 'INV-2026-0418',
    particulars: 'Bharat Precision Gears',
    metric: '₹1,42,780',
    status: 'Paid',
    badgeClass: 'bg-success-container text-on-success-container',
  },
  {
    ref: 'SKU-884',
    particulars: 'Brass Hex Nut M12',
    metric: '18 NOS',
    status: 'Low Stock',
    badgeClass: 'bg-warning-container text-on-warning-container',
  },
  {
    ref: 'INV-2026-0392',
    particulars: 'Deccan Forgings Pvt Ltd',
    metric: '₹84,500',
    status: 'Overdue',
    badgeClass: 'bg-danger-container text-on-danger-container',
  },
];

const INVOICE_PREVIEW_ITEMS = [
  {
    name: 'SS 304 Seamless Pipe 25mm',
    hsn: '7304',
    qty: '50 MTR',
    taxable: '₹85,000',
    gst: '18%',
    total: '₹1,00,300',
  },
  {
    name: 'Industrial Ball Valve 1"',
    hsn: '8481',
    qty: '40 NOS',
    taxable: '₹36,000',
    gst: '18%',
    total: '₹42,480',
  },
];

const STATUS_MEANINGS = [
  {
    label: 'Paid',
    badgeClass: 'bg-success-container text-on-success-container',
    description: 'Invoice balance settled in full and stock movements committed to the ledger.',
  },
  {
    label: 'Low Stock',
    badgeClass: 'bg-warning-container text-on-warning-container',
    description: 'Available quantity has dropped at or below the SKU reorder threshold.',
  },
  {
    label: 'Overdue',
    badgeClass: 'bg-danger-container text-on-danger-container',
    description: 'Unpaid receivable past due date requiring follow-up or statement export.',
  },
];

const PALETTE_SWATCHES = [
  { name: 'Terracotta', hex: '#6C1605', swatchClass: 'bg-light-primary', textDark: false },
  { name: 'Patina Teal', hex: '#156A5E', swatchClass: 'bg-light-secondary', textDark: false },
  { name: 'Limestone', hex: '#FAF9F6', swatchClass: 'bg-light-surface border border-border-strong', textDark: true },
  { name: 'Ledger Rule', hex: '#E3E2DF', swatchClass: 'bg-border-subtle border border-border-strong', textDark: true },
];

const INDIA_FORMATS = [
  { label: 'Currency', value: '₹48,72,450', note: 'Indian Lakhs & Crores grouping (en-IN)' },
  { label: 'Dates', value: '14 Dec 2026', note: 'Unambiguous ledger & invoice timestamps' },
  { label: 'Tax identity', value: 'GSTIN · HSN', note: '15-char GSTIN, intra CGST/SGST vs IGST' },
  { label: 'Ledger safety', value: 'Atomic RPC', note: 'Stock deducted on issue, never on draft' },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Add Items',
    description:
      'Maintain SKUs, categories, HSN codes, units of measurement, cost & selling prices, and reorder alerts with an immutable movement log.',
    href: '/items',
    cta: 'Open Inventory',
  },
  {
    step: '02',
    title: 'Create Invoice',
    description:
      'Pick registered customers and SKUs. Compute CGST + SGST or IGST cleanly, issue sequential bills, and export print-ready GST PDFs.',
    href: '/invoices/new',
    cta: 'Create GST Invoice',
  },
  {
    step: '03',
    title: 'Record Payment',
    description:
      'Log full or partial settlements via Cash, UPI, Bank Transfer, or Cheque and reconcile real-time party ledger statements.',
    href: '/payments',
    cta: 'Open Payments',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-light-surface/95 backdrop-blur-sm border-b border-border-subtle">
        <div className="max-w-[1280px] mx-auto px-gutter-md sm:px-page-margin h-16 flex items-center justify-between gap-gutter-md">
          <Link href="/" className="flex items-center gap-gutter-sm group">
            <span className="w-7 h-7 rounded bg-light-primary flex items-center justify-center shrink-0">
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <rect x="2" y="3" width="14" height="2.5" fill="#FAF9F6" />
                <rect x="2" y="7.75" width="10" height="2.5" fill="#FFA997" />
                <rect x="2" y="12.5" width="14" height="2.5" fill="#FAF9F6" />
              </svg>
            </span>
            <span className="font-display font-bold text-[22px] tracking-tight text-light-on-surface uppercase">
              StockFlow
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-gutter-xl font-label text-label-lg text-light-on-surface-variant">
            <a href="#features" className="hover:text-light-primary transition-colors">
              Features
            </a>
            <a href="#workflow" className="hover:text-light-primary transition-colors">
              Workflow
            </a>
            <a href="#india" className="hover:text-light-primary transition-colors">
              GST Billing
            </a>
            <Link href="/dashboard" className="hover:text-light-primary transition-colors">
              Dashboard
            </Link>
          </nav>

          <div className="flex items-center gap-gutter-sm">
            <Link
              href="/login"
              className="px-gutter-md py-gutter-sm rounded border border-border-strong font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/invoices/new"
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
            >
              Create Invoice
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-[1280px] mx-auto px-gutter-md sm:px-page-margin py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
              <div className="inline-flex items-center gap-gutter-sm self-start px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container border border-border-subtle">
                <span className="w-2 h-2 rounded-full bg-light-secondary" aria-hidden="true" />
                <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                  Industrial Inventory &amp; GST Ledger
                </span>
              </div>

              <h1 className="font-display font-bold text-[48px] sm:text-[64px] lg:text-[78px] leading-[0.94] tracking-tight text-light-on-surface">
                Every item in.
                <br />
                Every invoice out.
                <br />
                <span className="text-light-primary">One ledger.</span>
              </h1>

              <p className="font-body text-body-md sm:text-title-md font-normal text-light-on-surface-variant max-w-xl leading-relaxed">
                Built for Indian manufacturers, wholesalers, and distributors. Track SKU stock
                movements, generate GST-compliant invoices, and reconcile customer and supplier
                ledgers in PostgreSQL.
              </p>

              <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-gutter-sm px-6 py-3 rounded bg-light-primary text-light-on-primary border border-light-primary font-label text-label-lg hover:bg-light-primary-container transition-colors"
                >
                  <span>Get Started</span>
                  <span aria-hidden="true">&rarr;</span>
                </Link>
                <a
                  href="#features"
                  className="inline-flex items-center gap-gutter-sm px-6 py-3 rounded bg-light-surface-container-lowest text-light-on-surface border border-border-strong font-label text-label-lg hover:bg-light-surface-container-low transition-colors"
                >
                  View Features
                </a>
              </div>
            </div>

            {/* Live Ledger Preview Card */}
            <div className="lg:col-span-6">
              <div className="bg-light-surface-container-lowest border border-border-strong rounded overflow-hidden">
                <div className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-b border-border-subtle flex items-center justify-between">
                  <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                    Sample Ledger Snapshot
                  </span>
                  <span className="font-mono text-label-sm text-light-secondary">
                    POSTGRESQL · REALTIME
                  </span>
                </div>

                {/* Top Summary Numbers */}
                <div className="grid grid-cols-2 border-b border-border-subtle">
                  <div className="p-gutter-lg border-r border-border-subtle">
                    <p className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                      Stock Value
                    </p>
                    <p className="mt-gutter-xs font-mono text-[24px] sm:text-[28px] font-medium tabular-nums text-light-on-surface">
                      ₹48,72,450
                    </p>
                  </div>
                  <div className="p-gutter-lg">
                    <p className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                      Receivables
                    </p>
                    <p className="mt-gutter-xs font-mono text-[24px] sm:text-[28px] font-medium tabular-nums text-light-primary">
                      ₹12,34,800
                    </p>
                  </div>
                </div>

                {/* Preview Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border-subtle bg-light-surface-container-low/60 font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                        <th className="px-gutter-md py-gutter-sm">Ref</th>
                        <th className="px-gutter-md py-gutter-sm">Particulars</th>
                        <th className="px-gutter-md py-gutter-sm text-right">Qty / Amt</th>
                        <th className="px-gutter-md py-gutter-sm text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle font-body text-body-sm">
                      {LEDGER_PREVIEW_ROWS.map((row) => (
                        <tr key={row.ref} className="hover:bg-light-surface-container-low/50">
                          <td className="px-gutter-md py-gutter-sm font-mono text-label-sm text-light-on-surface">
                            {row.ref}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-light-on-surface">
                            {row.particulars}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right font-mono tabular-nums text-light-on-surface">
                            {row.metric}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-sm font-label text-label-sm ${row.badgeClass}`}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Tax Invoice Preview & Status Colours */}
        <section
          id="features"
          className="border-y border-border-subtle bg-light-surface-container-low py-14 lg:py-20"
        >
          <div className="max-w-[1280px] mx-auto px-gutter-md sm:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Tax Invoice Showcase */}
            <div className="lg:col-span-7 bg-light-surface-container-lowest border border-border-strong rounded overflow-hidden">
              <div className="px-gutter-lg py-gutter-md border-b border-border-subtle flex flex-wrap items-center justify-between gap-gutter-sm">
                <div>
                  <p className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                    Tax Invoice · 14 Dec 2026
                  </p>
                  <p className="font-mono text-title-md text-light-on-surface mt-0.5">
                    INV-2026-0418
                  </p>
                </div>
                <div className="flex items-center gap-gutter-sm">
                  <span className="font-mono text-label-sm text-light-on-surface-variant">
                    GSTIN 27AAAAA0000A1Z5
                  </span>
                  <span className="px-2.5 py-1 rounded-sm bg-success-container text-on-success-container font-label text-label-sm uppercase">
                    Paid
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border-subtle bg-light-surface-container-low font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                      <th className="px-gutter-md py-gutter-sm">Item</th>
                      <th className="px-gutter-md py-gutter-sm">HSN</th>
                      <th className="px-gutter-md py-gutter-sm text-right">Qty</th>
                      <th className="px-gutter-md py-gutter-sm text-right">Taxable</th>
                      <th className="px-gutter-md py-gutter-sm text-right">GST</th>
                      <th className="px-gutter-md py-gutter-sm text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle font-body text-body-sm">
                    {INVOICE_PREVIEW_ITEMS.map((item) => (
                      <tr key={item.name}>
                        <td className="px-gutter-md py-gutter-md font-medium text-light-on-surface">
                          {item.name}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-mono text-label-sm text-light-on-surface-variant">
                          {item.hsn}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-right font-mono tabular-nums">
                          {item.qty}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-right font-mono tabular-nums">
                          {item.taxable}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-right font-mono tabular-nums">
                          {item.gst}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-right font-mono tabular-nums font-medium">
                          {item.total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-gutter-lg py-gutter-md bg-light-surface-container-low border-t border-border-subtle flex flex-wrap items-center justify-between gap-gutter-md">
                <div className="flex flex-wrap items-center gap-gutter-lg font-mono text-label-md text-light-on-surface-variant">
                  <span>Taxable: ₹1,21,000</span>
                  <span>CGST 9%: ₹10,890</span>
                  <span>SGST 9%: ₹10,890</span>
                </div>
                <div className="font-mono text-title-md font-semibold text-light-on-surface">
                  Total: ₹1,42,780
                </div>
              </div>
            </div>

            {/* Status Colours & Design System Meaning */}
            <div className="lg:col-span-5 flex flex-col gap-gutter-lg">
              <div>
                <p className="font-label text-label-sm uppercase tracking-wider text-light-primary">
                  Status Colours
                </p>
                <h2 className="mt-gutter-xs font-display font-bold text-headline-lg text-light-on-surface">
                  One colour, one meaning
                </h2>
                <p className="mt-gutter-xs font-body text-body-md text-light-on-surface-variant">
                  Every table, badge, and ledger cell enforces strict visual semantics so floor
                  operators and accountants spot exceptions immediately.
                </p>
              </div>

              <div className="flex flex-col gap-gutter-sm">
                {STATUS_MEANINGS.map((item) => (
                  <div
                    key={item.label}
                    className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-md flex items-start gap-gutter-md"
                  >
                    <span
                      className={`shrink-0 px-2.5 py-0.5 rounded-sm font-label text-label-sm uppercase ${item.badgeClass}`}
                    >
                      {item.label}
                    </span>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm pt-gutter-xs">
                {PALETTE_SWATCHES.map((swatch) => (
                  <div
                    key={swatch.name}
                    className={`rounded p-gutter-sm ${swatch.swatchClass} ${
                      swatch.textDark ? 'text-light-on-surface' : 'text-light-on-primary'
                    }`}
                  >
                    <p className="font-label text-label-sm">{swatch.name}</p>
                    <p className="font-mono text-[11px] opacity-85">{swatch.hex}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Terracotta CTA Banner */}
        <section id="start" className="bg-light-primary text-light-on-primary py-12 lg:py-16">
          <div className="max-w-[1280px] mx-auto px-gutter-md sm:px-page-margin flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg">
            <div className="max-w-2xl">
              <h2 className="font-display font-bold text-[32px] sm:text-[42px] leading-tight">
                Put your stock and your billing on one ledger
              </h2>
              <p className="mt-gutter-sm font-body text-body-md text-light-on-primary-container">
                Atomic PostgreSQL transactions connect every issued invoice to inventory movements,
                GST breakdowns, and party balances.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
              <Link
                href="/login"
                className="px-6 py-3 rounded bg-light-surface text-light-primary font-label text-label-lg hover:bg-light-surface-container-lowest transition-colors"
              >
                Get Started
              </Link>
              <Link
                href="/dashboard"
                className="px-6 py-3 rounded border border-light-on-primary/40 text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors"
              >
                Open Workspace
              </Link>
            </div>
          </div>
        </section>

        {/* Made for India Section */}
        <section id="india" className="bg-light-surface py-14 lg:py-20 border-b border-border-subtle">
          <div className="max-w-[1280px] mx-auto px-gutter-md sm:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <p className="font-label text-label-sm uppercase tracking-wider text-light-primary">
                Made for India
              </p>
              <h2 className="mt-gutter-xs font-display font-bold text-[32px] sm:text-[38px] leading-tight text-light-on-surface">
                Formats your accountant already uses
              </h2>
              <p className="mt-gutter-sm font-body text-body-md text-light-on-surface-variant leading-relaxed">
                No US-centric tax workarounds. StockFlow validates 15-character GSTINs, switches
                between intra-state CGST/SGST and inter-state IGST automatically by party state, and
                renders reports ready for filing and audit review.
              </p>
            </div>

            <div className="lg:col-span-7 bg-light-surface-container-lowest border border-border-strong rounded divide-y divide-border-subtle">
              {INDIA_FORMATS.map((row) => (
                <div
                  key={row.label}
                  className="px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-xs"
                >
                  <div>
                    <p className="font-label text-label-md text-light-on-surface">{row.label}</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {row.note}
                    </p>
                  </div>
                  <span className="font-mono text-title-md text-light-on-surface shrink-0">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3-Step Workflow Section */}
        <section id="workflow" className="bg-light-inverse-surface text-light-inverse-on-surface py-14 lg:py-20">
          <div className="max-w-[1280px] mx-auto px-gutter-md sm:px-page-margin">
            <div className="max-w-2xl mb-10">
              <p className="font-label text-label-sm uppercase tracking-wider text-light-inverse-primary">
                Operational Flow
              </p>
              <h2 className="mt-gutter-xs font-display font-bold text-[34px] sm:text-[42px] leading-tight">
                From item master to settled payment
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="border border-light-on-surface-variant/50 bg-light-on-surface/40 rounded p-gutter-xl flex flex-col justify-between gap-gutter-lg"
                >
                  <div>
                    <span className="font-mono text-headline-lg text-light-inverse-primary">
                      {item.step}
                    </span>
                    <h3 className="mt-gutter-sm font-display font-bold text-headline-md text-light-inverse-on-surface">
                      {item.title}
                    </h3>
                    <p className="mt-gutter-xs font-body text-body-sm text-light-surface-dim leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <Link
                    href={item.href}
                    className="inline-flex items-center gap-gutter-xs font-label text-label-md text-light-inverse-primary hover:underline"
                  >
                    <span>{item.cta}</span>
                    <span aria-hidden="true">&rarr;</span>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-light-inverse-surface border-t border-light-on-surface-variant/30 text-light-surface-dim py-gutter-xl">
        <div className="max-w-[1280px] mx-auto px-gutter-md sm:px-page-margin flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-md">
          <div>
            <p className="font-display font-bold text-headline-sm uppercase text-light-inverse-on-surface">
              StockFlow
            </p>
            <p className="font-body text-body-sm text-light-surface-dim">
              System for billing and stock management
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-lg font-label text-label-sm">
            <Link href="/dashboard" className="hover:text-light-inverse-on-surface">
              Dashboard
            </Link>
            <Link href="/items" className="hover:text-light-inverse-on-surface">
              Inventory
            </Link>
            <Link href="/parties" className="hover:text-light-inverse-on-surface">
              Parties
            </Link>
            <Link href="/invoices" className="hover:text-light-inverse-on-surface">
              Invoices
            </Link>
            <Link href="/payments" className="hover:text-light-inverse-on-surface">
              Payments
            </Link>
            <Link href="/reports" className="hover:text-light-inverse-on-surface">
              Reports
            </Link>
            <Link href="/settings" className="hover:text-light-inverse-on-surface">
              Settings
            </Link>
            <span className="text-light-surface-dim/75">&copy; 2026</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
