'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Party, PartyType } from '@/types/database';
import { formatCurrency, INDIAN_STATES } from '@/lib/gst';
import { hasPermission } from '@/lib/rbac';
import { isValidGSTIN, isValidPhone, isValidPincode, validateNonNegativeNumber } from '@/lib/validation';
import { Badge } from '@/components/ui/Badge';
import { KpiCard } from '@/components/ui/KpiCard';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Pagination } from '@/components/ui/Pagination';
import { useToast } from '@/components/ui/Toast';

const PAGE_SIZE = 8;

function PartiesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { workspace, refreshWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const canManageParties = hasPermission(workspace?.profile?.role, 'manage_parties');
  const canManagePayments = hasPermission(workspace?.profile?.role, 'manage_payments');

  const [parties, setParties] = useState<Party[]>([]);
  const [totalParties, setTotalParties] = useState(0);
  const [availableStates, setAvailableStates] = useState<string[]>([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    activeCount: 0,
    customersCount: 0,
    suppliersCount: 0,
    totalReceivables: 0,
    totalPayables: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Tabs & Filters synced with URL
  const initialTabParam = searchParams.get('tab');
  const initialTab: 'all' | 'customer' | 'supplier' =
    initialTabParam === 'customer' || initialTabParam === 'supplier' ? initialTabParam : 'all';

  const [tabType, setTabType] = useState<'all' | 'customer' | 'supplier'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [viewParty, setViewParty] = useState<Party | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Party | null>(null);

  const [form, setForm] = useState<{
    type: PartyType;
    name: string;
    contact_person: string;
    phone: string;
    email: string;
    gstin: string;
    state: string;
    address: string;
    city: string;
    pincode: string;
    opening_balance: number;
    opening_balance_type: 'receivable' | 'payable';
    is_active: boolean;
  }>({
    type: 'customer',
    name: '',
    contact_person: '',
    phone: '',
    email: '',
    gstin: '',
    state: 'Maharashtra',
    address: '',
    city: '',
    pincode: '',
    opening_balance: 0,
    opening_balance_type: 'receivable',
    is_active: true,
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const param = searchParams.get('tab');
    const resolved: 'all' | 'customer' | 'supplier' =
      param === 'customer' || param === 'supplier' ? param : 'all';
    setTabType(resolved);
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleTabChange = (nextTab: 'all' | 'customer' | 'supplier') => {
    setTabType(nextTab);
    setPage(1);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('action');
    if (nextTab === 'all') params.delete('tab');
    else params.set('tab', nextTab);
    const qs = params.toString();
    router.push(qs ? `/parties?${qs}` : '/parties', { scroll: false });
  };

  const loadParties = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await DataService.getPartiesPage({
        page,
        pageSize: PAGE_SIZE,
        type: tabType,
        state: stateFilter,
        activeStatus: activeFilter,
        q: debouncedQuery,
      });
      setParties(data.parties);
      setTotalParties(data.total);
      setAvailableStates(data.availableStates);
      setSummary(data.summary);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load parties.');
    } finally {
      setLoading(false);
    }
  }, [page, tabType, stateFilter, activeFilter, debouncedQuery]);

  useEffect(() => {
    loadParties();
  }, [loadParties]);

  const openNewModal = useCallback(() => {
    if (!canManageParties) {
      showToast('You do not have permission to create parties.', 'error');
      return;
    }
    setEditingParty(null);
    setFormError('');
    setForm({
      type: 'customer',
      name: '',
      contact_person: '',
      phone: '',
      email: '',
      gstin: '',
      state: 'Maharashtra',
      address: '',
      city: '',
      pincode: '',
      opening_balance: 0,
      opening_balance_type: 'receivable',
      is_active: true,
    });
    setIsModalOpen(true);
  }, [canManageParties, showToast]);

  useEffect(() => {
    if (!loading && searchParams.get('action') === 'add') {
      openNewModal();
      const params = new URLSearchParams(searchParams.toString());
      params.delete('action');
      const qs = params.toString();
      router.replace(qs ? `/parties?${qs}` : '/parties', { scroll: false });
    }
  }, [loading, searchParams, openNewModal, router]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, tabType, stateFilter, activeFilter]);

  const openEditModal = (party: Party) => {
    setEditingParty(party);
    setFormError('');
    setForm({
      type: party.type,
      name: party.name,
      contact_person: party.contact_person || '',
      phone: party.phone || '',
      email: party.email || '',
      gstin: party.gstin || '',
      state: party.state || 'Maharashtra',
      address: party.address || '',
      city: party.city || '',
      pincode: party.pincode || '',
      opening_balance: party.opening_balance || 0,
      opening_balance_type:
        party.opening_balance_type || (party.type === 'supplier' ? 'payable' : 'receivable'),
      is_active: party.is_active ?? true,
    });
    setIsModalOpen(true);
  };

  const handleSaveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!form.name.trim()) {
      setFormError('Party name is required.');
      return;
    }
    if (form.gstin.trim() && !isValidGSTIN(form.gstin)) {
      setFormError('Invalid GSTIN format. Must be a valid 15-character GSTIN.');
      return;
    }
    if (form.phone.trim() && !isValidPhone(form.phone)) {
      setFormError('Phone number must contain 10 to 15 digits.');
      return;
    }
    if (form.pincode.trim() && !isValidPincode(form.pincode)) {
      setFormError('PIN code must be a valid 6-digit Indian postal code.');
      return;
    }
    const balErr = validateNonNegativeNumber(Number(form.opening_balance), 'Opening balance');
    if (balErr) {
      setFormError(balErr);
      return;
    }

    setSaving(true);
    try {
      await DataService.saveParty({
        id: editingParty?.id,
        ...form,
        opening_balance: Number(form.opening_balance || 0),
      });
      setIsModalOpen(false);
      showToast(editingParty ? 'Party updated.' : `Added party: ${form.name.trim()}`);
      await Promise.all([loadParties(), refreshWorkspace()]);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save party.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteParty = async () => {
    if (!deleteTarget) return;
    await DataService.deleteParty(deleteTarget.id);
    showToast(`Deleted party ${deleteTarget.name}.`);
    await Promise.all([loadParties(), refreshWorkspace()]);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setDebouncedQuery('');
    handleTabChange('all');
    setStateFilter('all');
    setActiveFilter('all');
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Page Header */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">Parties</h2>
            <span className="font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low border border-border-subtle text-light-on-surface-variant">
              B2B Directory
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            Manage your customers and suppliers, GSTINs, place of supply states, and party ledgers.
          </p>
        </div>

        {canManageParties && (
          <button
            type="button"
            onClick={openNewModal}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded border border-light-primary font-label text-label-lg hover:bg-light-primary-container shrink-0"
          >
            <span className="material-symbols-outlined text-title-md">person_add</span>
            <span>+ Add Party</span>
          </button>
        )}
      </section>

      {/* 4 Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch">
        <KpiCard
          label="Total Parties"
          value={summary.totalCount}
          subtext={`${summary.activeCount} active · ${summary.totalCount - summary.activeCount} inactive`}
          badgeText="Directory"
          badgeTone="neutral"
          icon="groups"
          iconTone="primary"
        />
        <KpiCard
          label="Customers"
          value={summary.customersCount}
          subtext="Buyers & distributors"
          badgeText="Sales"
          badgeTone="success"
          icon="storefront"
          iconTone="success"
        />
        <KpiCard
          label="Suppliers"
          value={summary.suppliersCount}
          subtext={`${formatCurrency(summary.totalPayables)} payable`}
          badgeText="Vendors"
          badgeTone="neutral"
          icon="local_shipping"
          iconTone="neutral"
        />
        <KpiCard
          label="Outstanding Receivables"
          value={formatCurrency(summary.totalReceivables)}
          subtext="Net receivable across customers"
          badgeText={summary.totalReceivables > 0 ? 'Collectible' : 'Settled'}
          badgeTone={summary.totalReceivables > 0 ? 'warning' : 'success'}
          icon="call_received"
          iconTone="warning"
        />
      </section>

      {error && (
        <div className="p-gutter-md rounded bg-danger-container text-on-danger-container font-body text-body-sm">
          {error}
        </div>
      )}

      {/* Main Directory Card */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col">
        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Party Type Tabs"
          className="px-gutter-lg pt-gutter-sm border-b border-border-subtle flex flex-wrap items-center gap-gutter-md bg-light-surface-container-low"
        >
          <button
            role="tab"
            type="button"
            aria-selected={tabType === 'all'}
            onClick={() => handleTabChange('all')}
            className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg ${
              tabType === 'all'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span>All Parties</span>
            <span className="font-label text-label-sm px-gutter-xs rounded-sm bg-light-surface-container border border-border-subtle text-light-on-surface tabular-nums">
              {summary.totalCount}
            </span>
          </button>

          <button
            role="tab"
            type="button"
            aria-selected={tabType === 'customer'}
            onClick={() => handleTabChange('customer')}
            className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg ${
              tabType === 'customer'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span>Customers</span>
            <span className="font-label text-label-sm px-gutter-xs rounded-sm bg-success-container text-on-success-container tabular-nums">
              {summary.customersCount}
            </span>
          </button>

          <button
            role="tab"
            type="button"
            aria-selected={tabType === 'supplier'}
            onClick={() => handleTabChange('supplier')}
            className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg ${
              tabType === 'supplier'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span>Suppliers</span>
            <span className="font-label text-label-sm px-gutter-xs rounded-sm bg-warning-container text-on-warning-container tabular-nums">
              {summary.suppliersCount}
            </span>
          </button>
        </div>

        {/* Search & Filters */}
        <div className="p-gutter-md lg:px-gutter-lg border-b border-border-subtle flex flex-col xl:flex-row xl:items-center xl:justify-between gap-gutter-sm">
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-gutter-sm flex-1">
            <div className="flex items-center gap-gutter-sm bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs flex-1 min-w-[240px] max-w-md focus-within:border-light-primary">
              <span className="material-symbols-outlined text-title-md text-light-on-surface-variant">
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by party name, phone, or GSTIN..."
                className="w-full bg-transparent border-0 p-0 text-body-sm font-body text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by party type"
              value={tabType}
              onChange={(e) => handleTabChange(e.target.value as 'all' | 'customer' | 'supplier')}
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            >
              <option value="all">All Types</option>
              <option value="customer">Customers</option>
              <option value="supplier">Suppliers</option>
            </select>

            <select
              aria-label="Filter by state"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            >
              <option value="all">All States</option>
              {availableStates.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by active status"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
          </div>

          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            Showing {totalParties} {totalParties === 1 ? 'party' : 'parties'}
          </span>
        </div>

        {/* Table or Empty State */}
        {loading ? (
          <div className="p-section text-center font-body text-body-sm text-light-on-surface-variant">
            Loading parties from PostgreSQL...
          </div>
        ) : parties.length === 0 ? (
          <div className="p-section flex flex-col items-center justify-center text-center gap-gutter-sm">
            <span className="w-12 h-12 rounded bg-light-surface-container-low border border-border-subtle flex items-center justify-center">
              <span className="material-symbols-outlined text-headline-md text-light-on-surface-variant">
                person_search
              </span>
            </span>
            <h3 className="font-headline text-headline-sm text-light-on-surface">
              No matching parties found
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant max-w-prose">
              No customers or suppliers match your current filters. Reset filters or add a new party.
            </p>
            <div className="flex items-center gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={resetFilters}
                className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
              >
                Clear filters
              </button>
              {canManageParties && (
                <button
                  type="button"
                  onClick={openNewModal}
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg"
                >
                  + Add Party
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-light-surface-container-low border-b border-border-subtle">
                  <tr>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Party Name
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Party Type
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Contact Person
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Phone
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      GSTIN
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      State
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Outstanding Balance
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {parties.map((party) => (
                    <tr
                      key={party.id}
                      className="hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
                    >
                      <td className="px-gutter-sm py-gutter-sm">
                        <div className="flex items-center gap-gutter-xs">
                          <span className="font-title text-title-sm text-light-on-surface">
                            {party.name}
                          </span>
                          {!party.is_active && (
                            <span className="font-label text-label-sm uppercase px-gutter-xs rounded-sm bg-light-surface-container border border-border-subtle text-light-on-surface-variant">
                              Inactive
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-gutter-sm py-gutter-sm whitespace-nowrap">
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
                      </td>
                      <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-body text-body-sm text-light-on-surface">
                        {party.contact_person || '—'}
                      </td>
                      <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {party.phone || '—'}
                      </td>
                      <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-mono text-mono-sm text-light-on-surface-variant">
                        {party.gstin || 'URP'}
                      </td>
                      <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-body text-body-sm text-light-on-surface">
                        {party.state}
                      </td>
                      <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap">
                        <div className="flex flex-col items-end">
                          <span
                            className={`font-mono text-mono-sm tabular-nums ${
                              party.balance_direction === 'receivable'
                                ? 'text-success'
                                : party.balance_direction === 'payable'
                                ? 'text-danger'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {formatCurrency(party.outstanding_balance || 0)}
                          </span>
                          <span
                            className={`font-label text-label-sm ${
                              party.balance_direction === 'receivable'
                                ? 'text-success'
                                : party.balance_direction === 'payable'
                                ? 'text-danger'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {party.balance_direction === 'receivable'
                              ? 'Receivable'
                              : party.balance_direction === 'payable'
                              ? 'Payable'
                              : 'Settled'}
                          </span>
                        </div>
                      </td>
                      <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-gutter-xs">
                          <button
                            type="button"
                            title="View Details"
                            onClick={() => setViewParty(party)}
                            className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-sm">
                              visibility
                            </span>
                          </button>
                          {canManageParties && (
                            <button
                              type="button"
                              title="Edit Party"
                              onClick={() => openEditModal(party)}
                              className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container"
                            >
                              <span className="material-symbols-outlined text-title-sm">edit</span>
                            </button>
                          )}
                          <Link
                            href={`/parties/${party.id}/ledger`}
                            title="View Ledger"
                            className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-sm">
                              menu_book
                            </span>
                          </Link>
                          {canManagePayments && (
                            <button
                              type="button"
                              title="Record Payment"
                              onClick={() =>
                                router.push(`/payments?action=record&partyId=${party.id}`)
                              }
                              className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-secondary hover:bg-light-surface-container"
                            >
                              <span className="material-symbols-outlined text-title-sm">
                                payments
                              </span>
                            </button>
                          )}
                          {canManageParties && (
                            <button
                              type="button"
                              title="Delete Party"
                              onClick={() => setDeleteTarget(party)}
                              className="p-gutter-xs rounded text-light-on-surface-variant hover:text-danger hover:bg-danger-container"
                            >
                              <span className="material-symbols-outlined text-title-sm">delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={page}
              pageSize={PAGE_SIZE}
              totalItems={totalParties}
              itemLabel="parties"
              onPageChange={setPage}
            />
          </>
        )}
      </section>

      {/* Modal: Add / Edit Party */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingParty ? 'Edit Party Details' : 'Add New Party'}
        subtitle="Register a customer or supplier with GSTIN, state, and opening ledger balance."
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveParty} className="flex flex-col gap-gutter-md">
          {formError && (
            <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Party Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Bharat Forge Components Pvt Ltd"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Party Type *
              </label>
              <select
                value={form.type}
                onChange={(e) => {
                  const newType = e.target.value as PartyType;
                  setForm({
                    ...form,
                    type: newType,
                    opening_balance_type: newType === 'supplier' ? 'payable' : 'receivable',
                  });
                }}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              >
                <option value="customer">Customer</option>
                <option value="supplier">Supplier</option>
                <option value="both">Both</option>
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Contact Person
              </label>
              <input
                type="text"
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                placeholder="e.g. Vikram Deshmukh"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">Phone Number</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98220 00000"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="accounts@company.in"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                GSTIN (15-Digit)
              </label>
              <input
                type="text"
                maxLength={15}
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                placeholder="27AAACB1234F1Z5"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono uppercase text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">State *</label>
              <select
                required
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Billing Address
              </label>
              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Plot No., MIDC Industrial Area..."
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Pune"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">PIN Code</label>
              <input
                type="text"
                maxLength={6}
                value={form.pincode}
                onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                placeholder="411026"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Opening Balance (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.opening_balance}
                onChange={(e) => setForm({ ...form, opening_balance: Number(e.target.value) })}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Balance Type
              </label>
              <select
                value={form.opening_balance_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    opening_balance_type: e.target.value as 'receivable' | 'payable',
                  })
                }
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
              >
                <option value="receivable">Receivable (To Collect)</option>
                <option value="payable">Payable (To Pay)</option>
              </select>
            </div>

            <div className="sm:col-span-2 flex items-center gap-gutter-sm">
              <input
                id="party-active-toggle"
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="w-4 h-4 rounded-sm border-border-strong text-light-primary focus:ring-light-primary"
              />
              <label
                htmlFor="party-active-toggle"
                className="font-label text-label-md text-light-on-surface"
              >
                Party is Active
              </label>
            </div>
          </div>

          <footer className="pt-gutter-md border-t border-border-subtle flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Party'}
            </button>
          </footer>
        </form>
      </Modal>

      {/* Modal: View Party Details */}
      <Modal
        isOpen={Boolean(viewParty)}
        onClose={() => setViewParty(null)}
        title={viewParty?.name || 'Party Details'}
        eyebrow={viewParty?.type.toUpperCase()}
        maxWidth="xl"
      >
        {viewParty && (
          <div className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm bg-light-surface-container-low border border-border-subtle rounded p-gutter-md">
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  GSTIN
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {viewParty.gstin || 'URP (Unregistered)'}
                </span>
              </div>
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  State
                </span>
                <span className="font-body text-body-sm text-light-on-surface">
                  {viewParty.state}
                </span>
              </div>
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  Contact Person / Phone
                </span>
                <span className="font-body text-body-sm text-light-on-surface">
                  {viewParty.contact_person || '—'} · {viewParty.phone || '—'}
                </span>
              </div>
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  Outstanding Balance
                </span>
                <span className="font-mono text-mono-sm text-light-primary">
                  {formatCurrency(viewParty.outstanding_balance || 0)} (
                  {viewParty.balance_direction})
                </span>
              </div>
              {viewParty.address && (
                <div className="sm:col-span-2">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                    Address
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface">
                    {viewParty.address}
                    {viewParty.city ? `, ${viewParty.city}` : ''}{' '}
                    {viewParty.pincode ? `- ${viewParty.pincode}` : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-gutter-sm">
              <Link
                href={`/parties/${viewParty.id}/ledger`}
                className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md"
              >
                Open Party Ledger
              </Link>
              {canManageParties && (
                <button
                  type="button"
                  onClick={() => {
                    const p = viewParty;
                    setViewParty(null);
                    openEditModal(p);
                  }}
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Edit Party
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteParty}
        title="Delete Party"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? Parties linked to invoices or payments cannot be deleted.`}
        confirmLabel="Delete Party"
        variant="danger"
      />
    </div>
  );
}

export default function PartiesPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div className="py-12 text-center">Loading parties...</div>}>
        <PartiesContent />
      </Suspense>
    </AppLayout>
  );
}
