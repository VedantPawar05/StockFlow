'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { AppLayout } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Item, Invoice, Party, CompanySettings } from '@/types/database';
import { formatCurrency } from '@/lib/gst';
import { Badge } from '@/components/ui/Badge';
import { 
  Package, 
  AlertTriangle, 
  ArrowUpRight, 
  ArrowDownLeft, 
  FileText, 
  CreditCard, 
  Plus, 
  ArrowDownToLine, 
  Layers, 
  TrendingUp,
  Clock,
  ArrowRight,
  ShieldAlert
} from 'lucide-react';

export default function DashboardPage() {
  const [metrics, setMetrics] = useState<{
    totalStockValue: number;
    lowStockCount: number;
    lowStockItems: Item[];
    totalOutstandingReceivables: number;
    totalOutstandingPayables: number;
    recentInvoices: Invoice[];
  } | null>(null);

  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [m, c] = await Promise.all([
        DataService.getDashboardMetrics(),
        DataService.getCompanySettings(),
      ]);
      setMetrics(m);
      setCompany(c);
      setLoading(false);
    }
    load();
  }, []);

  if (loading) {
    return (
      <AppLayout>
        <div className="py-20 text-center text-slate-400">Loading business overview...</div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-8">
        {/* Welcome & Business Profile Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Executive Dashboard
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Welcome back. Real-time overview of inventory valuation, low stock alerts, and GST billing.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <Link
              href="/invoices/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>Create Invoice</span>
            </Link>
            <Link
              href="/items"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>Stock In</span>
            </Link>
            <Link
              href="/payments"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <CreditCard className="w-4 h-4" />
              <span>Record Payment</span>
            </Link>
          </div>
        </div>

        {/* 4 Core Required KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* KPI 1: Total Stock Value */}
          <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-xs hover:border-slate-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Total Stock Value
              </span>
              <div className="w-9 h-9 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                <Package className="w-5 h-5" />
              </div>
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-2 font-mono">
              {formatCurrency(metrics?.totalStockValue || 0)}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
              <span>Inventory asset valuation</span>
              <Link href="/items" className="text-sky-600 hover:underline font-medium">
                View items →
              </Link>
            </div>
          </div>

          {/* KPI 2: Low-Stock Item Count */}
          <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-xs hover:border-slate-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-600 uppercase tracking-wider">
                Low-Stock Items
              </span>
              <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>
            <div className="text-2xl font-bold text-rose-700 mt-2 font-mono">
              {metrics?.lowStockCount || 0}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
              <span>Below reorder threshold</span>
              <Link href="/items" className="text-rose-600 hover:underline font-medium">
                Restock now →
              </Link>
            </div>
          </div>

          {/* KPI 3: Total Outstanding Receivables */}
          <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-xs hover:border-slate-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-600 uppercase tracking-wider">
                Receivables
              </span>
              <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <ArrowDownLeft className="w-5 h-5" />
              </div>
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-2 font-mono">
              {formatCurrency(metrics?.totalOutstandingReceivables || 0)}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
              <span>Pending from customers</span>
              <Link href="/invoices" className="text-amber-600 hover:underline font-medium">
                View unpaid →
              </Link>
            </div>
          </div>

          {/* KPI 4: Total Outstanding Payables */}
          <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-xs hover:border-slate-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">
                Payables
              </span>
              <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <ArrowUpRight className="w-5 h-5" />
              </div>
            </div>
            <div className="text-2xl font-bold text-indigo-700 mt-2 font-mono">
              {formatCurrency(metrics?.totalOutstandingPayables || 0)}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
              <span>Due to suppliers</span>
              <Link href="/parties" className="text-indigo-600 hover:underline font-medium">
                Party master →
              </Link>
            </div>
          </div>
        </div>

        {/* Dashboard Lower Section: Recent Invoices & Low-Stock Alerts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Recent Invoices Table */}
          <div className="lg:col-span-2 bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-600" />
                Recent Sales Invoices
              </h2>
              <Link
                href="/invoices"
                className="text-xs text-sky-600 hover:text-sky-700 font-semibold flex items-center gap-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Invoice #</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {(metrics?.recentInvoices || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No invoices generated yet.
                      </td>
                    </tr>
                  ) : (
                    (metrics?.recentInvoices || []).map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3 font-semibold text-slate-900 font-mono">
                          <Link href={`/invoices/${inv.id}`} className="text-sky-600 hover:underline">
                            {inv.invoice_number}
                          </Link>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {inv.party?.name}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {inv.invoice_date}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">
                          {formatCurrency(inv.grand_total)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Badge
                            variant={
                              inv.status === 'paid'
                                ? 'success'
                                : inv.status === 'partial'
                                ? 'warning'
                                : 'danger'
                            }
                          >
                            {inv.status.toUpperCase()}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right 1 Col: Low-Stock Urgent Alerts */}
          <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-rose-50/40">
              <h2 className="text-sm font-bold text-rose-800 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                Critical Low-Stock Alerts
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-bold">
                {metrics?.lowStockItems.length || 0}
              </span>
            </div>

            <div className="p-4 flex-1 overflow-y-auto space-y-3">
              {(metrics?.lowStockItems || []).length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs">
                  All inventory levels are healthy above reorder thresholds!
                </div>
              ) : (
                (metrics?.lowStockItems || []).map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg border border-rose-100 bg-rose-50/30 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-xs text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {item.sku} • {item.category}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-rose-700">
                        {item.current_stock_qty} {item.unit_of_measure}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Min: {item.reorder_threshold}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-100 text-center">
              <Link
                href="/items"
                className="text-xs font-semibold text-sky-600 hover:text-sky-700 inline-flex items-center gap-1"
              >
                <span>Open Item Master to restock</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
