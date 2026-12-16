'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { DataService } from '@/lib/storage';
import { hasPermission } from '@/lib/rbac';
import { Invoice, Item, UserProfile } from '@/types/database';
import { formatCurrency } from '@/lib/gst';

interface HeaderProps {
  onMenuToggle: () => void;
  profile: UserProfile | null;
  lowStockItems: Item[];
  overdueInvoices: Invoice[];
}

function getPageMeta(pathname: string | null): { section: string; title: string } {
  if (!pathname || pathname.startsWith('/dashboard')) {
    return { section: 'Dashboard', title: 'Dashboard Overview' };
  }
  if (pathname.startsWith('/items')) {
    return { section: 'Inventory', title: 'Inventory Management' };
  }
  if (pathname.startsWith('/parties')) {
    return {
      section: 'Parties',
      title: pathname.includes('/ledger') ? 'Party Statement & Ledger' : 'Parties',
    };
  }
  if (pathname.startsWith('/invoices')) {
    return { section: 'Invoices', title: 'Invoices' };
  }
  if (pathname.startsWith('/payments')) {
    return { section: 'Payments', title: 'Payments' };
  }
  if (pathname.startsWith('/reports')) {
    return { section: 'Reports', title: 'Reports & Analytics' };
  }
  if (pathname.startsWith('/settings')) {
    return { section: 'Settings', title: 'Settings' };
  }
  return { section: 'Operations', title: 'StockFlow' };
}

function getInitials(name?: string | null): string {
  if (!name) return 'SF';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Header: React.FC<HeaderProps> = ({
  onMenuToggle,
  profile,
  lowStockItems,
  overdueInvoices,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<
    Array<{ id: string; label: string; sub: string; href: string; badge: string }>
  >([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const meta = getPageMeta(pathname);
  const notifCount = lowStockItems.length + overdueInvoices.length;
  const canCreateInvoice = hasPermission(profile?.role, 'manage_invoices');

  useEffect(() => {
    const q = globalQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      DataService.globalSearch(q)
        .then(setSearchResults)
        .catch(() => setSearchResults([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [globalQuery]);

  return (
    <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-border-subtle print:hidden">
      <div className="h-16 px-gutter-md lg:px-gutter-xl flex items-center justify-between gap-gutter-md">
      <div className="flex items-center gap-gutter-md min-w-0">
        <button
          type="button"
          aria-label="Open navigation"
          onClick={onMenuToggle}
          className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-border-subtle bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container shrink-0"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            menu
          </span>
        </button>

        <div className="flex flex-col min-w-0">
          <nav aria-label="Breadcrumb" className="flex items-center gap-gutter-xs">
            <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Operations
            </span>
            <span className="font-label text-label-sm text-light-on-surface-variant">/</span>
            <span className="font-label text-label-sm uppercase text-light-primary">
              {meta.section}
            </span>
          </nav>
          <h1 className="font-headline text-headline-md text-light-on-surface leading-tight truncate">
            {meta.title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-gutter-sm lg:gap-gutter-md shrink-0">
        {/* Mobile Search Toggle */}
        <button
          type="button"
          aria-label="Toggle search"
          onClick={() => setMobileSearchOpen((v) => !v)}
          className="md:hidden inline-flex items-center justify-center w-9 h-9 bg-light-surface-container-lowest text-light-on-surface rounded border border-border-subtle hover:bg-light-surface-container-low"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            {mobileSearchOpen ? 'close' : 'search'}
          </span>
        </button>

        {/* Global Search */}
        <div className="relative hidden md:block">
          <div className="flex items-center gap-gutter-sm bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs w-64 lg:w-80 focus-within:border-light-primary transition-colors duration-state-change ease-state-change">
            <span
              className="material-symbols-outlined text-title-md text-light-on-surface-variant"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              aria-label="Global search"
              value={globalQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Search SKU, party, GSTIN, invoice..."
              className="w-full bg-transparent border-0 p-0 text-body-sm font-body text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
            />
          </div>

          {searchFocused && globalQuery.trim().length > 0 && (
            <div className="absolute left-0 right-0 mt-1 bg-light-surface-container-lowest border border-border-strong rounded shadow-lg z-40 overflow-hidden">
              {searchResults.length === 0 ? (
                <div className="p-gutter-md font-body text-body-sm text-light-on-surface-variant">
                  No matching SKUs, parties, or invoices.
                </div>
              ) : (
                <ul className="divide-y divide-border-subtle max-h-80 overflow-y-auto">
                  {searchResults.map((res) => (
                    <li key={res.id}>
                      <button
                        type="button"
                        onMouseDown={() => {
                          setGlobalQuery('');
                          router.push(res.href);
                        }}
                        className="w-full text-left px-gutter-md py-gutter-sm hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-title text-title-sm text-light-on-surface truncate">
                            {res.label}
                          </div>
                          <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                            {res.sub}
                          </div>
                        </div>
                        <span className="font-label text-label-sm px-gutter-xs py-gutter-xs rounded-sm bg-light-surface-container text-light-on-surface-variant shrink-0">
                          {res.badge}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Notifications Popover */}
        <div className="relative">
          <button
            type="button"
            aria-label={`Notifications (${notifCount} alerts)`}
            onClick={() => setNotifOpen(!notifOpen)}
            className="relative inline-flex items-center justify-center w-9 h-9 bg-light-surface-container-lowest text-light-on-surface rounded border border-border-subtle hover:bg-light-surface-container-low hover:border-border-strong transition-colors duration-state-change ease-state-change"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              notifications
            </span>
            {notifCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center px-gutter-xs min-w-4 h-4 rounded-sm bg-light-primary text-light-on-primary font-label text-label-sm tabular-nums">
                {notifCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setNotifOpen(false)} />
              <div className="absolute right-0 mt-2 w-80 bg-light-surface-container-lowest border border-border-strong rounded shadow-xl z-30 overflow-hidden">
                <header className="px-gutter-md py-gutter-sm border-b border-border-subtle bg-light-surface-container-low flex items-center justify-between">
                  <span className="font-title text-title-sm text-light-on-surface">
                    Operational Alerts
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                    {notifCount} active
                  </span>
                </header>
                <div className="max-h-80 overflow-y-auto divide-y divide-border-subtle">
                  {notifCount === 0 ? (
                    <div className="p-gutter-md font-body text-body-sm text-light-on-surface-variant">
                      No low-stock or overdue invoice alerts.
                    </div>
                  ) : (
                    <>
                      {overdueInvoices.slice(0, 5).map((inv) => (
                        <Link
                          key={inv.id}
                          href={`/invoices/${inv.id}`}
                          onClick={() => setNotifOpen(false)}
                          className="block px-gutter-md py-gutter-sm hover:bg-light-surface-container-low"
                        >
                          <div className="flex items-center justify-between gap-gutter-sm">
                            <span className="font-mono text-mono-sm text-danger">
                              {inv.invoice_number} OVERDUE
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                              {formatCurrency(Math.max(0, inv.grand_total - inv.paid_amount))}
                            </span>
                          </div>
                          <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                            {inv.party?.name} · Due {inv.due_date}
                          </div>
                        </Link>
                      ))}
                      {lowStockItems.slice(0, 5).map((it) => (
                        <Link
                          key={it.id}
                          href="/items?tab=low"
                          onClick={() => setNotifOpen(false)}
                          className="block px-gutter-md py-gutter-sm hover:bg-light-surface-container-low"
                        >
                          <div className="flex items-center justify-between gap-gutter-sm">
                            <span className="font-title text-title-sm text-light-on-surface truncate">
                              {it.name}
                            </span>
                            <span className="font-label text-label-sm text-warning shrink-0">
                              {it.current_stock_qty <= 0 ? 'OUT OF STOCK' : 'LOW STOCK'}
                            </span>
                          </div>
                          <div className="font-body text-body-sm text-light-on-surface-variant">
                            {it.current_stock_qty} {it.unit_of_measure} remaining (Min{' '}
                            {it.reorder_threshold})
                          </div>
                        </Link>
                      ))}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* User Avatar & Name */}
        <Link
          href="/settings?tab=security"
          className="hidden sm:flex items-center gap-gutter-sm pl-gutter-sm border-l border-border-subtle hover:opacity-80"
        >
          <div className="w-8 h-8 rounded-full bg-light-secondary text-light-on-secondary flex items-center justify-center shrink-0">
            <span className="font-label text-label-md">
              {getInitials(profile?.full_name || profile?.email)}
            </span>
          </div>
          <span className="hidden xl:inline font-title text-title-sm text-light-on-surface max-w-[120px] truncate">
            {profile?.full_name || 'Account'}
          </span>
        </Link>

        {/* Prominent Create Invoice CTA (RBAC-gated) */}
        {canCreateInvoice && (
          <Link
            href="/invoices?tab=create"
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded border border-light-primary font-label hover:bg-light-primary-container transition-colors duration-state-change ease-state-change shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add_circle
            </span>
            <span className="font-label text-label-lg hidden sm:inline">Create Invoice</span>
          </Link>
        )}
      </div>
      </div>

      {/* Collapsible Mobile Search Panel */}
      {mobileSearchOpen && (
        <div className="md:hidden px-gutter-md pb-gutter-sm border-t border-border-subtle bg-light-surface-container-low">
          <div className="relative pt-gutter-sm">
            <div className="flex items-center gap-gutter-sm bg-light-surface-container-lowest border border-border-subtle rounded px-gutter-sm py-gutter-xs focus-within:border-light-primary">
              <span
                className="material-symbols-outlined text-title-md text-light-on-surface-variant"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                aria-label="Mobile global search"
                value={globalQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search SKU, party, GSTIN, invoice..."
                className="w-full bg-transparent border-0 p-0 text-body-sm font-body text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
              />
            </div>

            {searchFocused && globalQuery.trim().length > 0 && (
              <div className="mt-1 bg-light-surface-container-lowest border border-border-strong rounded shadow-lg overflow-hidden">
                {searchResults.length === 0 ? (
                  <div className="p-gutter-md font-body text-body-sm text-light-on-surface-variant">
                    No matching SKUs, parties, or invoices.
                  </div>
                ) : (
                  <ul className="divide-y divide-border-subtle max-h-64 overflow-y-auto">
                    {searchResults.map((res) => (
                      <li key={res.id}>
                        <button
                          type="button"
                          onMouseDown={() => {
                            setGlobalQuery('');
                            setMobileSearchOpen(false);
                            router.push(res.href);
                          }}
                          className="w-full text-left px-gutter-md py-gutter-sm hover:bg-light-surface-container-low flex items-center justify-between gap-gutter-sm"
                        >
                          <div className="min-w-0">
                            <div className="font-title text-title-sm text-light-on-surface truncate">
                              {res.label}
                            </div>
                            <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                              {res.sub}
                            </div>
                          </div>
                          <span className="font-label text-label-sm px-gutter-xs py-gutter-xs rounded-sm bg-light-surface-container text-light-on-surface-variant shrink-0">
                            {res.badge}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
