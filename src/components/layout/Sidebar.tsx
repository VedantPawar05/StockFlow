'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  LayoutDashboard, 
  Package, 
  Users, 
  FileText, 
  CreditCard, 
  Layers,
  Sparkles,
  Database
} from 'lucide-react';
import { isSupabaseConfigured } from '@/lib/supabase/client';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Item Master (Stock)', href: '/items', icon: Package },
  { label: 'Party Master', href: '/parties', icon: Users },
  { label: 'Sales & Invoices', href: '/invoices', icon: FileText },
  { label: 'Payments & Ledger', href: '/payments', icon: CreditCard },
];

export const Sidebar: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const pathname = usePathname();

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-64 bg-slate-900 text-white flex flex-col transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Logo & Name */}
        <div className="flex items-center gap-3 px-6 h-16 border-b border-slate-800 bg-slate-950/40">
          <div className="w-9 h-9 rounded-lg bg-sky-500 flex items-center justify-center text-white shadow-lg shadow-sky-500/30">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white">BharatStock</h1>
            <p className="text-[11px] text-slate-400 font-medium">GST Stock & Invoicing</p>
          </div>
        </div>

        {/* Navigation links */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Main Menu
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname?.startsWith(item.href));

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-sky-600 text-white shadow-md shadow-sky-600/20'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* System & Database Status */}
        <div className="p-4 m-3 rounded-xl bg-slate-800/80 border border-slate-700/60 text-xs">
          <div className="flex items-center gap-2 mb-2 font-medium text-slate-200">
            <Database className="w-3.5 h-3.5 text-sky-400" />
            <span>Database Mode</span>
          </div>
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${isSupabaseConfigured ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            <span className="text-slate-300 text-[11px]">
              {isSupabaseConfigured ? 'Connected to Supabase' : 'Local Sandbox Active'}
            </span>
          </div>
          <p className="text-[10px] text-slate-400 mt-1.5 leading-tight">
            Phase 1 Single-Tenant (Multi-tenant ready with business_id).
          </p>
        </div>

        {/* User / Business Info Footer */}
        <div className="p-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <div>
            <p className="font-semibold text-slate-200 text-xs truncate max-w-[130px]">Bharat Industrial</p>
            <p className="text-[10px] text-slate-400">Phase 1 MVP</p>
          </div>
          <span className="px-2 py-0.5 rounded bg-sky-950 text-sky-400 border border-sky-800/60 text-[10px] font-bold">
            v1.0
          </span>
        </div>
      </aside>
    </>
  );
};
