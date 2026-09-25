'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AppLayout } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Party, Item, CompanySettings } from '@/types/database';
import { formatCurrency, isInterstate, calculateLineTaxes, GST_RATES } from '@/lib/gst';
import { 
  ArrowLeft, 
  Plus, 
  Trash2, 
  Save, 
  AlertCircle, 
  CheckCircle2, 
  Info,
  Calendar,
  Building,
  UserCheck
} from 'lucide-react';

interface FormLineItem {
  itemId: string;
  itemName: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  availableStock: number;
  rate: number;
  gstRate: number;
}

export default function NewInvoicePage() {
  const router = useRouter();
  const [parties, setParties] = useState<Party[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form State
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]
  );
  const [notes, setNotes] = useState('Payment due within 30 days. Goods once sold will not be taken back.');

  // Line items state
  const [lineItems, setLineItems] = useState<FormLineItem[]>([]);

  useEffect(() => {
    async function init() {
      const [pts, itms, comp] = await Promise.all([
        DataService.getParties('customer'),
        DataService.getItems(),
        DataService.getCompanySettings(),
      ]);
      setParties(pts);
      setItems(itms);
      setCompany(comp);

      if (pts.length > 0) {
        setSelectedPartyId(pts[0].id);
      }

      if (itms.length > 0) {
        // Pre-fill with one line item
        const first = itms[0];
        setLineItems([
          {
            itemId: first.id,
            itemName: first.name,
            hsnCode: first.hsn_code || '',
            unit: first.unit_of_measure,
            quantity: 1,
            availableStock: first.current_stock_qty,
            rate: first.selling_price,
            gstRate: 18,
          },
        ]);
      }
      setLoading(false);
    }
    init();
  }, []);

  const selectedParty = parties.find((p) => p.id === selectedPartyId);
  const isInterStateTax = Boolean(
    company && selectedParty && isInterstate(company.state, selectedParty.state)
  );

  const handleAddItemRow = () => {
    if (items.length === 0) return;
    const defaultItem = items[0];
    setLineItems([
      ...lineItems,
      {
        itemId: defaultItem.id,
        itemName: defaultItem.name,
        hsnCode: defaultItem.hsn_code || '',
        unit: defaultItem.unit_of_measure,
        quantity: 1,
        availableStock: defaultItem.current_stock_qty,
        rate: defaultItem.selling_price,
        gstRate: 18,
      },
    ]);
  };

  const handleRemoveItemRow = (index: number) => {
    if (lineItems.length === 1) return;
    setLineItems(lineItems.filter((_, i) => i !== index));
  };

  const handleItemSelect = (index: number, itemId: string) => {
    const item = items.find((i) => i.id === itemId);
    if (!item) return;

    const updated = [...lineItems];
    updated[index] = {
      ...updated[index],
      itemId: item.id,
      itemName: item.name,
      hsnCode: item.hsn_code || '',
      unit: item.unit_of_measure,
      availableStock: item.current_stock_qty,
      rate: item.selling_price,
    };
    setLineItems(updated);
  };

  const handleLineChange = (index: number, field: keyof FormLineItem, val: any) => {
    const updated = [...lineItems];
    updated[index] = {
      ...updated[index],
      [field]: val,
    };
    setLineItems(updated);
  };

  // Compute live totals
  const calculatedLines = lineItems.map((line) => {
    return calculateLineTaxes(line.quantity, line.rate, line.gstRate, isInterStateTax);
  });

  const subtotal = calculatedLines.reduce((sum, l) => sum + l.taxableAmount, 0);
  const cgstTotal = calculatedLines.reduce((sum, l) => sum + l.cgstAmount, 0);
  const sgstTotal = calculatedLines.reduce((sum, l) => sum + l.sgstAmount, 0);
  const igstTotal = calculatedLines.reduce((sum, l) => sum + l.igstAmount, 0);
  const totalTax = cgstTotal + sgstTotal + igstTotal;
  const grandTotal = subtotal + totalTax;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartyId) {
      setErrorMsg('Please select a customer.');
      return;
    }
    if (lineItems.length === 0) {
      setErrorMsg('Please add at least one line item.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    try {
      const newInvoice = await DataService.createInvoice({
        party_id: selectedPartyId,
        invoice_date: invoiceDate,
        due_date: dueDate,
        notes,
        items: lineItems.map((l) => ({
          item_id: l.itemId,
          quantity: Number(l.quantity),
          rate: Number(l.rate),
          gst_rate: Number(l.gstRate),
        })),
      });

      router.push(`/invoices/${newInvoice.id}`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to create invoice.');
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="py-20 text-center text-slate-400">Loading invoice generator...</div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <form onSubmit={handleSubmit} className="space-y-6 max-w-5xl mx-auto pb-12">
        {/* Back Link & Title */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/invoices"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Create Tax Invoice</h1>
              <p className="text-xs text-slate-500">
                Auto-applies GST rules, decrements stock in Item Master, and generates official invoice
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/invoices"
              className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold transition"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-sm transition disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{submitting ? 'Generating...' : 'Save & Generate Invoice'}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Invoice Meta & Party Selection Box */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {/* Customer Dropdown */}
            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Customer (Billed To) *
              </label>
              <select
                required
                value={selectedPartyId}
                onChange={(e) => setSelectedPartyId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.state})
                  </option>
                ))}
              </select>

              {selectedParty && (
                <div className="mt-2.5 p-3 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-600 space-y-1">
                  <div className="font-semibold text-slate-800">{selectedParty.name}</div>
                  <div>GSTIN: <span className="font-mono">{selectedParty.gstin || 'Unregistered'}</span></div>
                  <div>State: <span className="font-semibold">{selectedParty.state}</span></div>
                  {selectedParty.address && <div>{selectedParty.address}, {selectedParty.city}</div>}
                </div>
              )}
            </div>

            {/* Invoice Date & Due Date */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Invoice Date *
              </label>
              <input
                type="date"
                required
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />

              <label className="block text-xs font-semibold text-slate-700 mb-1.5 mt-4">
                Payment Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* GST Nature & State Match Card */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  GST Calculation Rule
                </span>
                <div className="mt-2 flex items-center gap-2">
                  <span
                    className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold ${
                      isInterStateTax
                        ? 'bg-purple-100 text-purple-800 border border-purple-200'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {isInterStateTax ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
                  </span>
                </div>
                <div className="mt-3 text-xs text-slate-600 space-y-1">
                  <div>Seller State: <strong>{company?.state || 'Maharashtra'}</strong></div>
                  <div>Buyer State: <strong>{selectedParty?.state || 'Unknown'}</strong></div>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 mt-2 leading-tight">
                {isInterStateTax
                  ? 'States differ: 100% IGST is charged on line items.'
                  : 'States match: Tax is split 50% CGST and 50% SGST.'}
              </p>
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <h2 className="text-sm font-semibold text-slate-800">
              Line Items (Stock will be auto-deducted upon save)
            </h2>
            <button
              type="button"
              onClick={handleAddItemRow}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 rounded-lg text-xs font-semibold transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Item</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 min-w-[200px]">Item Description</th>
                  <th className="px-4 py-3 min-w-[100px]">HSN</th>
                  <th className="px-4 py-3 min-w-[100px] text-right">Quantity</th>
                  <th className="px-4 py-3 min-w-[110px] text-right">Rate (₹)</th>
                  <th className="px-4 py-3 min-w-[90px] text-right">GST %</th>
                  <th className="px-4 py-3 min-w-[110px] text-right">Taxable (₹)</th>
                  <th className="px-4 py-3 min-w-[110px] text-right">
                    {isInterStateTax ? 'IGST (₹)' : 'CGST+SGST (₹)'}
                  </th>
                  <th className="px-4 py-3 min-w-[110px] text-right">Total (₹)</th>
                  <th className="px-4 py-3 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {lineItems.map((line, idx) => {
                  const calc = calculatedLines[idx];
                  const hasStockWarning = line.quantity > line.availableStock;

                  return (
                    <tr key={idx} className="hover:bg-slate-50/60 transition">
                      <td className="px-4 py-3">
                        <select
                          value={line.itemId}
                          onChange={(e) => handleItemSelect(idx, e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 font-medium text-slate-800"
                        >
                          {items.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.name} (Stock: {it.current_stock_qty} {it.unit_of_measure})
                            </option>
                          ))}
                        </select>
                        {hasStockWarning && (
                          <div className="text-[11px] text-amber-600 flex items-center gap-1 mt-1 font-medium">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>Requested {line.quantity}, available {line.availableStock}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {line.hsnCode || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={line.quantity}
                            onChange={(e) =>
                              handleLineChange(idx, 'quantity', Number(e.target.value))
                            }
                            className="w-20 px-2 py-1 text-right border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                          <span className="text-[11px] text-slate-400 font-medium">{line.unit}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={line.rate}
                          onChange={(e) => handleLineChange(idx, 'rate', Number(e.target.value))}
                          className="w-24 px-2 py-1 text-right border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <select
                          value={line.gstRate}
                          onChange={(e) =>
                            handleLineChange(idx, 'gstRate', Number(e.target.value))
                          }
                          className="px-2 py-1 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                        >
                          {GST_RATES.map((r) => (
                            <option key={r} value={r}>
                              {r}%
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right font-medium">
                        {calc.taxableAmount.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-slate-600">
                        {isInterStateTax ? (
                          <span>{calc.igstAmount.toFixed(2)}</span>
                        ) : (
                          <span>
                            C: {calc.cgstAmount.toFixed(2)} + S: {calc.sgstAmount.toFixed(2)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900">
                        {calc.totalAmount.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          disabled={lineItems.length === 1}
                          onClick={() => handleRemoveItemRow(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded disabled:opacity-30 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Invoice Notes and Financial Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {/* Notes / Terms */}
          <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Terms & Conditions / Customer Notes
            </label>
            <textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Payment terms, delivery notes, or bank account details..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Totals Calculation Box */}
          <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-5 space-y-2.5 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Taxable Subtotal:</span>
              <span className="font-semibold text-slate-800">{formatCurrency(subtotal)}</span>
            </div>

            {isInterStateTax ? (
              <div className="flex justify-between">
                <span>Integrated GST (IGST):</span>
                <span className="font-semibold text-slate-800">{formatCurrency(igstTotal)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span>Central GST (CGST):</span>
                  <span className="font-semibold text-slate-800">{formatCurrency(cgstTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>State GST (SGST):</span>
                  <span className="font-semibold text-slate-800">{formatCurrency(sgstTotal)}</span>
                </div>
              </>
            )}

            <div className="flex justify-between border-t border-slate-100 pt-2 font-medium">
              <span>Total GST Tax:</span>
              <span>{formatCurrency(totalTax)}</span>
            </div>

            <div className="flex justify-between border-t-2 border-slate-900 pt-3 text-sm font-bold text-slate-900">
              <span>Invoice Grand Total:</span>
              <span className="text-base text-sky-700">{formatCurrency(grandTotal)}</span>
            </div>
          </div>
        </div>
      </form>
    </AppLayout>
  );
}
