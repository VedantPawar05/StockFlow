'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { LedgerEntry, Party } from '@/types/database';
import { formatCurrency } from '@/lib/gst';
import { generatePartyLedgerPDF } from '@/lib/pdf';
import { Badge } from '@/components/ui/Badge';

function PartyLedgerContent() {
  const params = useParams();
  const partyId = params.id as string;
  const { workspace } = useWorkspace();

  const [ledgerData, setLedgerData] = useState<{
    party: Party;
    entries: LedgerEntry[];
    currentBalance: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!partyId) return;
    setLoading(true);
    setError('');
    DataService.getPartyLedger(partyId)
      .then((data) => {
        setLedgerData(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load party ledger.');
        setLoading(false);
      });
  }, [partyId]);

  if (loading) {
    return (
      <div className="py-20 text-center font-body text-body-md text-light-on-surface-variant">
        Loading party ledger statement...
      </div>
    );
  }

  if (error || !ledgerData) {
    return (
      <div className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
        <p className="font-title text-title-md text-light-on-surface">
          {error || 'Party ledger not found.'}
        </p>
        <Link href="/parties" className="font-label text-label-md text-light-primary hover:underline">
          Back to Parties
        </Link>
      </div>
    );
  }

  const { party, entries, currentBalance } = ledgerData;
  const totalDebit = entries.reduce((sum, e) => sum + e.debit, 0);
  const totalCredit = entries.reduce((sum, e) => sum + e.credit, 0);

  const handleDownloadPdf = () => {
    if (!workspace?.company) return;
    generatePartyLedgerPDF(party, entries, currentBalance, workspace.company);
  };

  return (
    <div className="flex flex-col gap-gutter-xl pb-12">
      {/* Header */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md print:hidden">
        <div className="flex items-center gap-gutter-sm">
          <Link
            href="/parties"
            className="p-gutter-xs rounded border border-border-subtle text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low"
            aria-label="Back to parties"
          >
            <span className="material-symbols-outlined text-title-md">arrow_back</span>
          </Link>
          <div>
            <div className="flex items-center gap-gutter-sm">
              <h2 className="font-headline text-headline-lg text-light-on-surface">{party.name}</h2>
              <Badge
                variant={
                  party.type === 'customer'
                    ? 'success'
                    : party.type === 'supplier'
                    ? 'warning'
                    : 'info'
                }
              >
                {party.type}
              </Badge>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Chronological Statement of Accounts &amp; Transaction Ledger
            </p>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-title-sm text-light-primary">
              picture_as_pdf
            </span>
            <span>Download Statement</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
          >
            <span className="material-symbols-outlined text-title-sm">print</span>
            <span>Print Statement</span>
          </button>
        </div>
      </section>

      {/* Party Summary Card */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <div className="sm:col-span-2 flex flex-col gap-gutter-xs text-body-sm font-body text-light-on-surface-variant">
          <div className="font-title text-title-md text-light-on-surface">{party.name}</div>
          <div>
            GSTIN:{' '}
            <span className="font-mono text-mono-sm text-light-on-surface">
              {party.gstin || 'Unregistered (URP)'}
            </span>{' '}
            · State: <strong className="text-light-on-surface">{party.state}</strong>
          </div>
          {party.address && (
            <div>
              {party.address}
              {party.city ? `, ${party.city}` : ''} {party.pincode}
            </div>
          )}
          {(party.phone || party.email) && (
            <div className="font-mono text-mono-sm">
              {party.phone || ''} {party.email ? `· ${party.email}` : ''}
            </div>
          )}
        </div>

        <div className="p-gutter-md rounded bg-light-surface-container-low border border-border-subtle flex flex-col justify-center">
          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
            Current Net Balance
          </span>
          <div
            className={`font-headline text-display-lg tabular-nums mt-gutter-xs ${
              currentBalance > 0
                ? 'text-success'
                : currentBalance < 0
                ? 'text-danger'
                : 'text-light-on-surface'
            }`}
          >
            {formatCurrency(Math.abs(currentBalance))}
          </div>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {currentBalance > 0
              ? 'Net Receivable (Party owes business)'
              : currentBalance < 0
              ? 'Net Payable (Business owes party)'
              : 'Account Fully Settled'}
          </span>
        </div>
      </section>

      {/* Ledger Table */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded overflow-hidden">
        <header className="px-gutter-lg py-gutter-md border-b border-border-subtle bg-light-surface-container-low flex items-center justify-between">
          <h3 className="font-headline text-headline-sm text-light-on-surface">
            Statement of Account
          </h3>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            {entries.length} postings
          </span>
        </header>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-light-surface-container-low border-b border-border-subtle">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Date
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Description
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                  Voucher Ref
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                  Debit (₹)
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                  Credit (₹)
                </th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                  Running Balance (₹)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-light-surface-container-low">
                  <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    {entry.date}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface">
                    {entry.description}
                  </td>
                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-primary whitespace-nowrap">
                    {entry.type === 'invoice' ? (
                      <Link
                        href={`/invoices/${entry.id.replace('inv-', '')}`}
                        className="hover:underline"
                      >
                        {entry.reference}
                      </Link>
                    ) : (
                      entry.reference
                    )}
                  </td>
                  <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {entry.debit > 0 ? formatCurrency(entry.debit) : '—'}
                  </td>
                  <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-success tabular-nums">
                    {entry.credit > 0 ? formatCurrency(entry.credit) : '—'}
                  </td>
                  <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                    <span className={entry.balance >= 0 ? 'text-light-on-surface' : 'text-danger'}>
                      {formatCurrency(Math.abs(entry.balance))}{' '}
                      {entry.balance > 0 ? 'Dr' : entry.balance < 0 ? 'Cr' : ''}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-light-surface-container-low border-t-2 border-border-strong font-title text-title-sm text-light-on-surface">
              <tr>
                <td colSpan={3} className="px-gutter-md py-gutter-sm uppercase">
                  Totals
                </td>
                <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                  {formatCurrency(totalDebit)}
                </td>
                <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-success tabular-nums">
                  {formatCurrency(totalCredit)}
                </td>
                <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-primary tabular-nums">
                  {formatCurrency(Math.abs(currentBalance))}{' '}
                  {currentBalance > 0 ? 'Dr' : currentBalance < 0 ? 'Cr' : ''}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function PartyLedgerPage() {
  return (
    <AppLayout>
      <PartyLedgerContent />
    </AppLayout>
  );
}
