'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { AppLayout } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Invoice, CompanySettings, Payment } from '@/types/database';
import { formatCurrency, numberToWordsINR } from '@/lib/gst';
import { generateInvoicePDF } from '@/lib/pdf';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { 
  ArrowLeft, 
  Download, 
  CreditCard, 
  Printer, 
  Building2, 
  Calendar, 
  CheckCircle2, 
  Clock, 
  AlertCircle 
} from 'lucide-react';

export default function InvoiceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const invoiceId = params.id as string;

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  // Payment Modal State
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<'cash' | 'bank_transfer' | 'upi' | 'cheque'>('bank_transfer');
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [paymentRef, setPaymentRef] = useState<string>('');
  const [paymentNote, setPaymentNote] = useState<string>('');

  const loadData = async () => {
    setLoading(true);
    const [allInvoices, comp, allPayments] = await Promise.all([
      DataService.getInvoices(),
      DataService.getCompanySettings(),
      DataService.getPayments(),
    ]);

    const target = allInvoices.find((i) => i.id === invoiceId);
    if (target) {
      setInvoice(target);
      const invPayments = allPayments.filter((p) => p.invoice_id === invoiceId);
      setPayments(invPayments);
    }
    setCompany(comp);
    setLoading(false);
  };

  useEffect(() => {
    if (invoiceId) {
      loadData();
    }
  }, [invoiceId]);

  if (loading) {
    return (
      <AppLayout>
        <div className="py-20 text-center text-slate-400">Loading invoice details...</div>
      </AppLayout>
    );
  }

  if (!invoice || !company) {
    return (
      <AppLayout>
        <div className="py-20 text-center space-y-3">
          <p className="text-slate-600 font-semibold">Invoice not found.</p>
          <Link href="/invoices" className="text-sky-600 text-sm hover:underline">
            Back to all invoices
          </Link>
        </div>
      </AppLayout>
    );
  }

  const balanceDue = Math.max(0, invoice.grand_total - invoice.paid_amount);

  const handleDownloadPDF = () => {
    generateInvoicePDF(invoice, company);
  };

  const openPaymentModal = () => {
    setPaymentAmount(balanceDue);
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPaymentMode('bank_transfer');
    setPaymentRef('');
    setPaymentNote('');
    setIsPaymentModalOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice || paymentAmount <= 0) return;

    await DataService.recordPayment({
      invoice_id: invoice.id,
      party_id: invoice.party_id,
      amount: Number(paymentAmount),
      payment_mode: paymentMode,
      payment_date: paymentDate,
      reference_no: paymentRef,
      notes: paymentNote,
    });

    setIsPaymentModalOpen(false);
    loadData();
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl mx-auto pb-12">
        {/* Top bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/invoices"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-bold text-slate-900 font-mono tracking-tight">
                  {invoice.invoice_number}
                </h1>
                <Badge
                  variant={
                    invoice.status === 'paid'
                      ? 'success'
                      : invoice.status === 'partial'
                      ? 'warning'
                      : 'danger'
                  }
                >
                  {invoice.status.toUpperCase()}
                </Badge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Issued on {invoice.invoice_date} • Due: {invoice.due_date || 'Immediate'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {invoice.status !== 'paid' && (
              <button
                onClick={openPaymentModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
              >
                <CreditCard className="w-4 h-4" />
                <span>Record Payment</span>
              </button>
            )}

            <button
              onClick={handleDownloadPDF}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </button>
          </div>
        </div>

        {/* Invoice Paper Canvas */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          {/* Header Banner */}
          <div className="bg-slate-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold uppercase tracking-wider">{company.company_name}</h2>
              <div className="text-xs text-slate-300 mt-1 space-y-0.5">
                <div>GSTIN: <span className="font-mono font-semibold">{company.gstin || 'Unregistered'}</span></div>
                <div>{company.address}, {company.city} {company.pincode}</div>
                <div>State: {company.state} • Ph: {company.phone}</div>
              </div>
            </div>

            <div className="text-right">
              <span className="inline-block px-3 py-1 bg-sky-600 rounded-md text-xs font-bold tracking-wider uppercase mb-1">
                TAX INVOICE
              </span>
              <div className="font-mono text-sm text-slate-300 font-bold">{invoice.invoice_number}</div>
            </div>
          </div>

          {/* Parties & Dates Ribbon */}
          <div className="p-6 sm:p-8 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-6 bg-slate-50/50">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Billed To (Buyer)
              </span>
              <div className="text-base font-bold text-slate-900 mt-1">{invoice.party?.name}</div>
              <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                <div>GSTIN: <span className="font-mono font-semibold">{invoice.party?.gstin || 'URP'}</span></div>
                {invoice.party?.address && <div>{invoice.party?.address}, {invoice.party?.city}</div>}
                <div>State: <strong>{invoice.party?.state}</strong></div>
                {invoice.party?.phone && <div>Phone: {invoice.party?.phone}</div>}
              </div>
            </div>

            <div className="sm:text-right space-y-1.5 text-xs text-slate-600">
              <div>Invoice Date: <strong className="text-slate-800">{invoice.invoice_date}</strong></div>
              <div>Due Date: <strong className="text-slate-800">{invoice.due_date || 'On Receipt'}</strong></div>
              <div>Place of Supply: <strong className="text-slate-800">{invoice.place_of_supply}</strong></div>
              <div>
                Tax Nature:{' '}
                <span className={`font-semibold ${invoice.is_interstate ? 'text-purple-700' : 'text-sky-700'}`}>
                  {invoice.is_interstate ? 'Inter-State (IGST 100%)' : 'Intra-State (CGST + SGST 50/50)'}
                </span>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto p-6">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 text-slate-500 font-semibold uppercase text-[11px]">
                <tr>
                  <th className="py-2.5">#</th>
                  <th className="py-2.5">Description</th>
                  <th className="py-2.5">HSN</th>
                  <th className="py-2.5 text-right">Qty</th>
                  <th className="py-2.5 text-right">Rate</th>
                  <th className="py-2.5 text-right">Taxable</th>
                  <th className="py-2.5 text-right">
                    {invoice.is_interstate ? 'IGST' : 'CGST / SGST'}
                  </th>
                  <th className="py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {(invoice.items || []).map((line, idx) => (
                  <tr key={idx}>
                    <td className="py-3 text-slate-400 font-medium">{idx + 1}</td>
                    <td className="py-3 font-semibold text-slate-900">{line.item_name}</td>
                    <td className="py-3 font-mono text-xs text-slate-500">{line.hsn_code || '—'}</td>
                    <td className="py-3 text-right">
                      {line.quantity} {line.unit}
                    </td>
                    <td className="py-3 text-right">{line.rate.toFixed(2)}</td>
                    <td className="py-3 text-right font-medium">{line.taxable_amount.toFixed(2)}</td>
                    <td className="py-3 text-right text-xs">
                      {invoice.is_interstate ? (
                        <span>{line.gst_rate}% (₹{line.igst_amount.toFixed(2)})</span>
                      ) : (
                        <span>
                          {line.gst_rate / 2}% + {line.gst_rate / 2}% (₹{(line.cgst_amount + line.sgst_amount).toFixed(2)})
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right font-bold text-slate-900">
                      {line.total_amount.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Summary & Amount in Words */}
          <div className="p-6 bg-slate-50 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Amount in Words
              </span>
              <p className="text-xs font-semibold text-slate-800 mt-1 italic">
                {numberToWordsINR(invoice.grand_total)}
              </p>

              {invoice.notes && (
                <div className="mt-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Terms / Notes
                  </span>
                  <p className="text-xs text-slate-600 mt-0.5">{invoice.notes}</p>
                </div>
              )}
            </div>

            <div className="space-y-2 text-xs text-slate-600 sm:text-right">
              <div className="flex justify-between sm:justify-end gap-6">
                <span>Taxable Subtotal:</span>
                <span className="font-semibold text-slate-900">{formatCurrency(invoice.subtotal)}</span>
              </div>

              {invoice.is_interstate ? (
                <div className="flex justify-between sm:justify-end gap-6">
                  <span>Integrated GST (IGST):</span>
                  <span className="font-semibold text-slate-900">{formatCurrency(invoice.igst_amount)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between sm:justify-end gap-6">
                    <span>Central GST (CGST):</span>
                    <span className="font-semibold text-slate-900">{formatCurrency(invoice.cgst_amount)}</span>
                  </div>
                  <div className="flex justify-between sm:justify-end gap-6">
                    <span>State GST (SGST):</span>
                    <span className="font-semibold text-slate-900">{formatCurrency(invoice.sgst_amount)}</span>
                  </div>
                </>
              )}

              <div className="flex justify-between sm:justify-end gap-6 border-t border-slate-200 pt-2 font-medium">
                <span>Total Tax Amount:</span>
                <span>{formatCurrency(invoice.total_tax)}</span>
              </div>

              <div className="flex justify-between sm:justify-end gap-6 border-t border-slate-300 pt-2 text-sm font-bold text-slate-900">
                <span>Grand Total:</span>
                <span className="text-base text-sky-700">{formatCurrency(invoice.grand_total)}</span>
              </div>

              <div className="flex justify-between sm:justify-end gap-6 text-xs text-emerald-700 font-semibold pt-1">
                <span>Amount Paid:</span>
                <span>{formatCurrency(invoice.paid_amount)}</span>
              </div>

              {balanceDue > 0 && (
                <div className="flex justify-between sm:justify-end gap-6 text-xs text-rose-700 font-bold pt-1">
                  <span>Balance Due:</span>
                  <span>{formatCurrency(balanceDue)}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Payments Registered Against this Invoice */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <h3 className="text-sm font-semibold text-slate-800">
              Payment Receipts for this Invoice
            </h3>
            {invoice.status !== 'paid' && (
              <button
                onClick={openPaymentModal}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-700"
              >
                + Add Payment
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5">Reference / UTR</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                      No payments recorded yet for this invoice.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3">{p.payment_date}</td>
                      <td className="px-4 py-3 uppercase font-medium">{p.payment_mode.replace('_', ' ')}</td>
                      <td className="px-4 py-3 font-mono text-xs">{p.reference_no || '—'}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{p.notes || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: Record Payment */}
        <Modal
          isOpen={isPaymentModalOpen}
          onClose={() => setIsPaymentModalOpen(false)}
          title={`Record Payment for ${invoice.invoice_number}`}
          subtitle={`Balance Due: ${formatCurrency(balanceDue)}`}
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
                max={balanceDue}
                required
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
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
                Reference / UTR No
              </label>
              <input
                type="text"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="e.g. UTR88921820"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Note
              </label>
              <input
                type="text"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder="e.g. Settled final balance"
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
                Save Payment
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </AppLayout>
  );
}
