'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AuthService } from '@/lib/storage';
import { Company, UserProfile } from '@/types/database';

interface NavItem {
  label: string;
  href: string;
  icon: string;
  badgeCount?: number;
}

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  company: Company | null;
  profile: UserProfile | null;
  lowStockBadgeCount: number;
}

function getInitials(name?: string | null): string {
  if (!name) return 'SF';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  company,
  profile,
  lowStockBadgeCount,
}) => {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    try {
      await AuthService.logout();
    } catch {
      // ignore
    }
    onClose();
    router.replace('/login');
    router.refresh();
  };

  const navItems: NavItem[] = [
    { label: 'Dashboard', href: '/dashboard', icon: 'dashboard' },
    {
      label: 'Inventory',
      href: '/items',
      icon: 'inventory_2',
      badgeCount: lowStockBadgeCount > 0 ? lowStockBadgeCount : undefined,
    },
    { label: 'Parties', href: '/parties', icon: 'groups' },
    { label: 'Invoices', href: '/invoices', icon: 'receipt_long' },
    { label: 'Payments', href: '/payments', icon: 'account_balance_wallet' },
    { label: 'Reports', href: '/reports', icon: 'bar_chart' },
    { label: 'Settings', href: '/settings', icon: 'settings' },
  ];

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-light-scrim/40 z-30 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        id="app-sidebar"
        aria-label="Primary Navigation"
        className={`fixed inset-y-0 left-0 z-40 w-64 min-h-screen bg-light-surface-container-low border-r border-border-subtle flex flex-col justify-between transform lg:translate-x-0 lg:static lg:shrink-0 transition-transform duration-surface-enter ease-surface-enter print:hidden ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col">
          {/* Brand Identity */}
          <div className="h-16 px-gutter-lg border-b border-border-subtle flex items-center justify-between gap-gutter-sm">
            <Link href="/dashboard" className="flex items-center gap-gutter-sm" onClick={onClose}>
              <div className="w-9 h-9 rounded bg-light-primary flex items-center justify-center shrink-0">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3" y="3" width="8" height="8" rx="1" fill="#FFFFFF" />
                  <rect x="13" y="3" width="8" height="8" rx="1" fill="#FFA997" />
                  <rect x="3" y="13" width="8" height="8" rx="1" fill="#FFA997" />
                  <rect x="13" y="13" width="8" height="8" rx="1" fill="#FFFFFF" />
                </svg>
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-headline-sm text-light-on-surface leading-none tracking-tight">
                  StockFlow
                </span>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  GST &amp; Inventory
                </span>
              </div>
            </Link>
            <button
              type="button"
              aria-label="Close navigation"
              onClick={onClose}
              className="lg:hidden p-gutter-xs rounded text-light-on-surface-variant hover:bg-light-surface-container"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                close
              </span>
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="p-gutter-md flex flex-col gap-gutter-xs">
            {navItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== '/dashboard' && pathname?.startsWith(item.href));

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={onClose}
                  className={`flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded transition-colors duration-state-change ease-state-change ${
                    isActive
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface hover:bg-light-surface-container'
                  }`}
                >
                  <span className="flex items-center gap-gutter-sm">
                    <span
                      className={`material-symbols-outlined text-title-md ${
                        isActive ? 'text-light-on-primary' : 'text-light-on-surface-variant'
                      }`}
                      style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span className="font-label text-label-lg">{item.label}</span>
                  </span>
                  {item.badgeCount !== undefined && (
                    <span
                      className={`font-label text-label-sm px-gutter-xs py-gutter-xs rounded-sm tabular-nums ${
                        isActive
                          ? 'bg-light-primary-container text-light-on-primary'
                          : 'bg-warning-container text-on-warning-container'
                      }`}
                    >
                      {item.badgeCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Company & User Info Footer */}
        <div className="p-gutter-md border-t border-border-subtle bg-light-surface-container flex flex-col gap-gutter-sm">
          <div className="flex flex-col gap-gutter-xs pb-gutter-sm border-b border-border-subtle">
            <span className="font-title text-title-sm text-light-on-surface truncate">
              {company?.name || 'Workspace Setup'}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
              GSTIN: {company?.gstin || 'Unregistered'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <div className="w-9 h-9 rounded-full bg-light-primary-container text-light-on-primary flex items-center justify-center shrink-0">
                <span className="font-label text-label-md">
                  {getInitials(profile?.full_name || profile?.email)}
                </span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-title-sm text-light-on-surface truncate">
                  {profile?.full_name || profile?.email || 'Authenticated User'}
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant capitalize truncate">
                  {profile?.role?.replace('_', ' ') || 'Owner'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              aria-label="Sign out"
              className="p-gutter-xs rounded border border-border-subtle bg-light-surface-container-lowest text-light-on-surface-variant hover:text-danger hover:border-danger shrink-0"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                logout
              </span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
