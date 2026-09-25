'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AppLayout } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Party, LedgerEntry } from '@/types/database';
import { formatCurrency } from '@/lib/gst';
import { Badge } from '@/components/ui/Badge';
import { 
  ArrowLeft, 
  Printer, 
  Download, 
  Building2, 
  MapPin, 
  Phone, 
  FileSpreadsheet, 
  ArrowDownLeft, 
  ArrowUpRight 
} from 'lucide-react';

export default function PartyLedgerPage() {
  const params = useParams();
  const partyId = params.id as string;

  const [ledgerData, setLedgerData] = useState<{
    party: Party;
    entries: LedgerEntry[];
    currentBalance: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (partyId) {
      DataService.getPartyLedger(partyId).then((data) => {
        setLedgerData(data);
        setLoading(false);
      });
    }
  }, [partyId]);

  if (loading) {
    return (
      <AppLayout>
        <div className="py-20 text-center text-slate-400">Loading party ledger statement...</div>
      </AppLayout>
    );
  }

  if (!ledgerData) {
    return (
      <AppLayout>
        <div className="py-20 text-center space-y-3">
          <p className="text-slate-600 font-semibold">Party ledger not found.</p>
          <Link href="/parties" className="text-sky-600 text-sm hover:underline">
            Back to parties
          </Link>
        </div>
      </AppLayout>
    );
  }

  const { party, entries, currentBalance } = ledgerData;
  const totalDebit = entries.reduce((sum, e) => sum + e.debit, 0);
  const totalCredit = entries.reduce((sum, e) => sum + e.credit, 0);

  const handlePrint = () => {
    window.print();
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-5xl mx-auto pb-12 print:p-0 print:m-0">
        {/* Top Header & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3">
            <Link
              href="/parties"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                  {party.name}
                </h1>
                <Badge
                  variant={
                    party.type === 'customer'
                      ? 'info'
                      : party.type === 'supplier'
                      ? 'warning'
                      : 'default'
                  }
                >
                  {party.type.toUpperCase()}
                </Badge>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Party Statement of Accounts & Chronological Transaction Ledger
              </p>
            </div>
          </div>

          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold shadow-xs transition"
          >
            <Printer className="w-4 h-4" />
            <span>Print Statement</span>
          </button>
        </div>

        {/* Party Profile Summary Card */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
          <div className="sm:col-span-2 space-y-1.5 text-xs text-slate-600">
            <div className="text-sm font-bold text-slate-900">{party.name}</div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">GSTIN:</span>
              <span className="font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-800">
                {party.gstin || 'Unregistered Person (URP)'}
              </span>
              <span>•</span>
              <span>State: <strong>{party.state}</strong></span>
            </div>
            {party.address && (
              <div className="flex items-center gap-1.5 text-slate-500">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{party.address}, {party.city} {party.pincode}</span>
              </div>
            )}
            {party.phone && (
              <div className="flex items-center gap-1.5 text-slate-500">
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>{party.phone} {party.email ? `• ${party.email}` : ''}</span>
              </div>
            )}
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-center">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Current Net Balance
            </span>
            <div
              className={`text-2xl font-bold mt-1 ${
                currentBalance > 0
                  ? 'text-rose-700'
                  : currentBalance < 0
                  ? 'text-emerald-700'
                  : 'text-slate-700'
              }`}
            >
              {formatCurrency(Math.abs(currentBalance))}
            </div>
            <span className="text-[11px] font-medium text-slate-500 mt-0.5">
              {currentBalance > 0
                ? party.type === 'customer'
                  ? 'Pending Receivable (Customer owes)'
                  : 'Pending Payable (Business owes)'
                : currentBalance < 0
                ? 'Advance / Credit Balance'
                : 'Account Fully Settled (NIL)'}
            </span>
          </div>
        </div>

        {/* Ledger Transaction Statement Table */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-sky-600" />
              Statement of Account
            </h2>
            <span className="text-xs text-slate-400 font-mono">
              Total {entries.length} Ledger Postings
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Particulars / Description</th>
                  <th className="px-4 py-3">Voucher Ref</th>
                  <th className="px-4 py-3 text-right">Debit (₹)</th>
                  <th className="px-4 py-3 text-right">Credit (₹)</th>
                  <th className="px-4 py-3 text-right">Running Balance (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap font-medium text-xs">
                      {entry.date}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      {entry.description}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-sky-600">
                      {entry.type === 'invoice' ? (
                        <Link href={`/invoices`} className="hover:underline">
                          {entry.reference}
                        </Link>
                      ) : (
                        entry.reference
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium text-slate-900">
                      {entry.debit > 0 ? formatCurrency(entry.debit) : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium text-emerald-700">
                      {entry.credit > 0 ? formatCurrency(entry.credit) : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold font-mono">
                      <span className={entry.balance > 0 ? 'text-rose-700' : 'text-slate-800'}>
                        {formatCurrency(entry.balance)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold text-slate-900 text-xs sm:text-sm">
                <tr>
                  <td colSpan={3} className="px-4 py-3 uppercase tracking-wider text-slate-600">
                    Grand Total
                  </td>
                  <td className="px-4 py-3 text-right">{formatCurrency(totalDebit)}</td>
                  <td className="px-4 py-3 text-right text-emerald-700">{formatCurrency(totalCredit)}</td>
                  <td className="px-4 py-3 text-right font-mono text-sky-700 text-sm">
                    {formatCurrency(currentBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
