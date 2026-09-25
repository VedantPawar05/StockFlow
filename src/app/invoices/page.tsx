'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { AppLayout } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Invoice, CompanySettings, Payment } from '@/types/database';
import { formatCurrency } from '@/lib/gst';
import { generateInvoicePDF } from '@/lib/pdf';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { 
  FileText, 
  Plus, 
  Search, 
  Download, 
  Eye, 
  CreditCard, 
  Calendar,
  AlertCircle
} from 'lucide-react';

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Record Payment Modal State
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<'cash' | 'bank_transfer' | 'upi' | 'cheque'>('bank_transfer');
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [paymentRef, setPaymentRef] = useState<string>('');
  const [paymentNote, setPaymentNote] = useState<string>('');

  const loadData = async () => {
    setLoading(true);
    const [invs, comp] = await Promise.all([
      DataService.getInvoices(),
      DataService.getCompanySettings(),
    ]);
    setInvoices(invs);
    setCompany(comp);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredInvoices = invoices.filter((inv) => {
    const matchesSearch =
      inv.invoice_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (inv.party?.name && inv.party.name.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesStatus = statusFilter === 'all' ? true : inv.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const handleDownloadPDF = (invoice: Invoice) => {
    if (!company) return;
    generateInvoicePDF(invoice, company);
  };

  const openPaymentModal = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    const balanceDue = Math.max(0, invoice.grand_total - invoice.paid_amount);
    setPaymentAmount(balanceDue);
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPaymentMode('bank_transfer');
    setPaymentRef('');
    setPaymentNote('');
    setIsPaymentModalOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || paymentAmount <= 0) return;

    await DataService.recordPayment({
      invoice_id: selectedInvoice.id,
      party_id: selectedInvoice.party_id,
      amount: Number(paymentAmount),
      payment_mode: paymentMode,
      payment_date: paymentDate,
      reference_no: paymentRef,
      notes: paymentNote,
    });

    setIsPaymentModalOpen(false);
    loadData();
  };

  const totalBilled = invoices.reduce((sum, i) => sum + i.grand_total, 0);
  const totalCollected = invoices.reduce((sum, i) => sum + i.paid_amount, 0);
  const totalOutstanding = Math.max(0, totalBilled - totalCollected);

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header & Main Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <FileText className="w-6 h-6 text-sky-600" />
              Sales & Invoices
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Create GST-compliant invoices, track settlement statuses, auto-deduct stock, and export PDF copies.
            </p>
          </div>

          <Link
            href="/invoices/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Invoice</span>
          </Link>
        </div>

        {/* Top Summary KPI Ribbon */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
            <span className="text-xs font-medium text-slate-500">Total Invoiced</span>
            <div className="text-xl font-bold text-slate-900 mt-1">
              {formatCurrency(totalBilled)}
            </div>
            <span className="text-[11px] text-slate-400">{invoices.length} invoices generated</span>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
            <span className="text-xs font-medium text-emerald-600">Total Collected</span>
            <div className="text-xl font-bold text-emerald-700 mt-1">
              {formatCurrency(totalCollected)}
            </div>
            <span className="text-[11px] text-slate-400">Recorded receipts</span>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
            <span className="text-xs font-medium text-rose-600">Balance Outstanding</span>
            <div className="text-xl font-bold text-rose-700 mt-1">
              {formatCurrency(totalOutstanding)}
            </div>
            <span className="text-[11px] text-slate-400">Unpaid / Partial due</span>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex border-b border-slate-200 gap-6 text-sm font-medium">
          {(['all', 'unpaid', 'partial', 'paid'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`pb-3 border-b-2 transition-colors capitalize ${
                statusFilter === tab
                  ? 'border-sky-600 text-sky-600 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab === 'all' ? 'All Invoices' : `${tab} (${invoices.filter((i) => i.status === tab).length})`}
            </button>
          ))}
        </div>

        {/* Invoice Table Container */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          {/* Search bar */}
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search by invoice number or customer name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Invoice No</th>
                  <th className="px-4 py-3">Customer (Buyer)</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Tax Nature</th>
                  <th className="px-4 py-3 text-right">Invoice Amount</th>
                  <th className="px-4 py-3 text-right">Paid / Balance</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No invoices found. Click "Create New Invoice" to generate one.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const balance = Math.max(0, inv.grand_total - inv.paid_amount);
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3.5 font-semibold text-slate-900 font-mono">
                          <Link
                            href={`/invoices/${inv.id}`}
                            className="hover:text-sky-600 hover:underline"
                          >
                            {inv.invoice_number}
                          </Link>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-slate-900">{inv.party?.name}</div>
                          <div className="text-xs text-slate-400 font-mono">
                            {inv.party?.gstin || 'URP'} • {inv.place_of_supply}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                          {inv.invoice_date}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                              inv.is_interstate
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {inv.is_interstate ? 'IGST (Inter)' : 'CGST+SGST'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                          {formatCurrency(inv.grand_total)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-medium">
                          <div className="text-emerald-700 text-xs">
                            Recd: {formatCurrency(inv.paid_amount)}
                          </div>
                          {balance > 0 ? (
                            <div className="text-rose-700 text-xs font-semibold">
                              Due: {formatCurrency(balance)}
                            </div>
                          ) : (
                            <div className="text-slate-400 text-[11px]">Settled</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-center">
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
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {inv.status !== 'paid' && (
                              <button
                                onClick={() => openPaymentModal(inv)}
                                title="Record Payment"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-md text-xs font-medium transition"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                <span>Pay</span>
                              </button>
                            )}

                            <button
                              onClick={() => handleDownloadPDF(inv)}
                              title="Download PDF"
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition"
                            >
                              <Download className="w-4 h-4 text-sky-600" />
                            </button>

                            <Link
                              href={`/invoices/${inv.id}`}
                              title="View Invoice"
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg transition"
                            >
                              <Eye className="w-4 h-4" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: Record Payment Against Invoice */}
        <Modal
          isOpen={isPaymentModalOpen}
          onClose={() => setIsPaymentModalOpen(false)}
          title={`Record Payment for ${selectedInvoice?.invoice_number}`}
          subtitle={`Customer: ${selectedInvoice?.party?.name}  •  Invoice Total: ${selectedInvoice ? formatCurrency(selectedInvoice.grand_total) : ''}`}
        >
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Amount (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={selectedInvoice ? selectedInvoice.grand_total - selectedInvoice.paid_amount : undefined}
                required
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Max pending balance for this invoice:{' '}
                <strong>
                  {selectedInvoice
                    ? formatCurrency(selectedInvoice.grand_total - selectedInvoice.paid_amount)
                    : ''}
                </strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Mode *
                </label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
                  <option value="upi">UPI / QR Code</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Date *
                </label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Transaction Ref / UTR / Cheque No
              </label>
              <input
                type="text"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="e.g. UTR1293847291 or Cheque #004512"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Note
              </label>
              <input
                type="text"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder="e.g. Part payment against 50% milestone"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition"
              >
                Confirm Payment
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </AppLayout>
  );
}
