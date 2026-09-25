'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { 
  Menu, 
  Plus, 
  ArrowDownToLine, 
  FilePlus, 
  UserPlus, 
  CreditCard,
  Building2
} from 'lucide-react';
import { CompanySettings } from '@/types/database';

interface HeaderProps {
  onMenuToggle: () => void;
  company: CompanySettings;
  onOpenStockIn?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onMenuToggle, company, onOpenStockIn }) => {
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between h-16 px-4 sm:px-6 bg-white border-b border-slate-200 shadow-xs">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuToggle}
          className="p-2 text-slate-500 rounded-lg lg:hidden hover:bg-slate-100 hover:text-slate-800"
          aria-label="Toggle menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
          <Building2 className="w-3.5 h-3.5 text-sky-600" />
          <span className="font-semibold text-slate-800">{company.company_name}</span>
          <span>•</span>
          <span>State: <strong className="text-slate-700">{company.state}</strong></span>
          <span>•</span>
          <span>GSTIN: <strong className="text-slate-700">{company.gstin || 'Unregistered'}</strong></span>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {/* Quick Action: New Invoice */}
        <Link
          href="/invoices/new"
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Invoice</span>
        </Link>

        {/* Quick Actions Dropdown */}
        <div className="relative">
          <button
            onClick={() => setQuickMenuOpen(!quickMenuOpen)}
            className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors"
          >
            <span>Quick Actions</span>
          </button>

          {quickMenuOpen && (
            <>
              <div 
                className="fixed inset-0 z-20" 
                onClick={() => setQuickMenuOpen(false)} 
              />
              <div className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 text-xs text-slate-700 animate-scaleUp">
                <Link
                  href="/items"
                  onClick={() => setQuickMenuOpen(false)}
                  className="flex items-center gap-2 px-3.5 py-2 hover:bg-slate-50 text-slate-800 font-medium"
                >
                  <ArrowDownToLine className="w-4 h-4 text-emerald-600" />
                  <span>Stock-In Receipt</span>
                </Link>
                <Link
                  href="/invoices/new"
                  onClick={() => setQuickMenuOpen(false)}
                  className="flex items-center gap-2 px-3.5 py-2 hover:bg-slate-50 text-slate-800 font-medium"
                >
                  <FilePlus className="w-4 h-4 text-sky-600" />
                  <span>Create Invoice</span>
                </Link>
                <Link
                  href="/parties"
                  onClick={() => setQuickMenuOpen(false)}
                  className="flex items-center gap-2 px-3.5 py-2 hover:bg-slate-50 text-slate-800 font-medium"
                >
                  <UserPlus className="w-4 h-4 text-indigo-600" />
                  <span>Add Party (Customer/Supplier)</span>
                </Link>
                <Link
                  href="/payments"
                  onClick={() => setQuickMenuOpen(false)}
                  className="flex items-center gap-2 px-3.5 py-2 hover:bg-slate-50 text-slate-800 font-medium"
                >
                  <CreditCard className="w-4 h-4 text-amber-600" />
                  <span>Record Payment</span>
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
