'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { AppLayout } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Payment, Invoice, Party } from '@/types/database';
import { formatCurrency } from '@/lib/gst';
import { Modal } from '@/components/ui/Modal';
import { 
  CreditCard, 
  Plus, 
  Search, 
  FileText, 
  ArrowUpRight, 
  Calendar, 
  CheckCircle2, 
  Receipt,
  User
} from 'lucide-react';

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<string>('all');

  // Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<'cash' | 'bank_transfer' | 'upi' | 'cheque'>('bank_transfer');
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    const [pmts, invs, pts] = await Promise.all([
      DataService.getPayments(),
      DataService.getInvoices(),
      DataService.getParties(),
    ]);
    setPayments(pmts);
    setInvoices(invs);
    setParties(pts);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const unpaidOrPartialInvoices = invoices.filter((i) => i.status !== 'paid');

  const openNewPaymentModal = () => {
    if (unpaidOrPartialInvoices.length > 0) {
      const first = unpaidOrPartialInvoices[0];
      setSelectedInvoiceId(first.id);
      setAmount(Math.max(0, first.grand_total - first.paid_amount));
    } else {
      setSelectedInvoiceId('');
      setAmount(0);
    }
    setPaymentMode('bank_transfer');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setReferenceNo('');
    setNotes('');
    setIsModalOpen(true);
  };

  const handleInvoiceSelect = (invId: string) => {
    setSelectedInvoiceId(invId);
    const inv = invoices.find((i) => i.id === invId);
    if (inv) {
      setAmount(Math.max(0, inv.grand_total - inv.paid_amount));
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoiceId || amount <= 0) return;

    const inv = invoices.find((i) => i.id === selectedInvoiceId);
    if (!inv) return;

    await DataService.recordPayment({
      invoice_id: selectedInvoiceId,
      party_id: inv.party_id,
      amount: Number(amount),
      payment_mode: paymentMode,
      payment_date: paymentDate,
      reference_no: referenceNo,
      notes,
    });

    setIsModalOpen(false);
    loadData();
  };

  const filteredPayments = payments.filter((p) => {
    const matchesSearch =
      (p.party?.name && p.party.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (p.invoice?.invoice_number && p.invoice.invoice_number.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (p.reference_no && p.reference_no.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesMode = modeFilter === 'all' || p.payment_mode === modeFilter;

    return matchesSearch && matchesMode;
  });

  const totalCollected = payments.reduce((sum, p) => sum + p.amount, 0);

  const currentSelectedInvoice = invoices.find((i) => i.id === selectedInvoiceId);
  const pendingOnSelected = currentSelectedInvoice
    ? Math.max(0, currentSelectedInvoice.grand_total - currentSelectedInvoice.paid_amount)
    : 0;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header and Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <CreditCard className="w-6 h-6 text-sky-600" />
              Payments & Receipts
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Record customer payments against invoices, update settlement balances, and track payment logs.
            </p>
          </div>

          <button
            onClick={openNewPaymentModal}
            disabled={unpaidOrPartialInvoices.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Record Payment</span>
          </button>
        </div>

        {/* Summary Ribbon */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
            <span className="text-xs font-medium text-slate-500">Total Payments Recorded</span>
            <div className="text-xl font-bold text-emerald-700 mt-1">
              {formatCurrency(totalCollected)}
            </div>
            <span className="text-[11px] text-slate-400">{payments.length} transactions processed</span>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
            <span className="text-xs font-medium text-amber-600">Pending Invoices</span>
            <div className="text-xl font-bold text-amber-700 mt-1">
              {unpaidOrPartialInvoices.length}
            </div>
            <span className="text-[11px] text-slate-400">Awaiting full settlement</span>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs">
            <span className="text-xs font-medium text-sky-600">Party Ledgers</span>
            <div className="text-xl font-bold text-slate-800 mt-1">
              {parties.length} Accounts
            </div>
            <Link
              href="/parties"
              className="text-[11px] text-sky-600 hover:underline flex items-center gap-1 mt-0.5"
            >
              <span>View Customer & Supplier Statements</span>
              <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Payments Table Container */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          {/* Search & Mode Filters */}
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between bg-slate-50/50">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search by party name, invoice #, or UTR/cheque..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Payment Mode:</span>
              <select
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="all">All Modes</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Receipt Date</th>
                  <th className="px-4 py-3">Party (Customer)</th>
                  <th className="px-4 py-3">Against Invoice</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Reference / UTR</th>
                  <th className="px-4 py-3 text-right">Amount (₹)</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                      No payment records found.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3.5 text-xs text-slate-600 font-medium whitespace-nowrap">
                        {p.payment_date}
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-slate-900">
                        {p.party?.name}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-sky-600">
                        {p.invoice ? (
                          <Link href={`/invoices/${p.invoice.id}`} className="hover:underline">
                            {p.invoice.invoice_number}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium text-xs uppercase">
                          {p.payment_mode.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                        {p.reference_no || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-emerald-700">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {p.notes || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: Record Payment */}
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="Record Payment Against Invoice"
          subtitle="Apply receipt to reduce invoice balance and update customer running ledger"
        >
          {unpaidOrPartialInvoices.length === 0 ? (
            <div className="py-6 text-center text-slate-500 text-sm">
              All invoices are currently fully paid!
            </div>
          ) : (
            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Unsettled Invoice *
                </label>
                <select
                  required
                  value={selectedInvoiceId}
                  onChange={(e) => handleInvoiceSelect(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-slate-800"
                >
                  {unpaidOrPartialInvoices.map((inv) => {
                    const due = inv.grand_total - inv.paid_amount;
                    return (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoice_number} — {inv.party?.name} (Due: {formatCurrency(due)})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Payment Amount (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={pendingOnSelected}
                  required
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Max remaining due on this invoice:{' '}
                  <strong className="text-slate-700">{formatCurrency(pendingOnSelected)}</strong>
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
                    <option value="upi">UPI</option>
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
                  Transaction Ref / UTR / Cheque Number
                </label>
                <input
                  type="text"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="e.g. UTR89012378 or Cheque #102938"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Cleared via HDFC Bank"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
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
          )}
        </Modal>
      </div>
    </AppLayout>
  );
}
