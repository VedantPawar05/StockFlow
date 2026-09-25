'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { AppLayout } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Party, PartyType } from '@/types/database';
import { formatCurrency, INDIAN_STATES } from '@/lib/gst';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { 
  Users, 
  UserPlus, 
  Search, 
  Edit, 
  Trash2, 
  FileSpreadsheet, 
  Phone, 
  MapPin,
  Building2,
  Receipt
} from 'lucide-react';

export default function PartiesPage() {
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'customer' | 'supplier'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);

  const [form, setForm] = useState<{
    type: PartyType;
    name: string;
    gstin: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    opening_balance: number;
  }>({
    type: 'customer',
    name: '',
    gstin: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: 'Maharashtra',
    pincode: '',
    opening_balance: 0,
  });

  const loadParties = async () => {
    setLoading(true);
    const data = await DataService.getParties();
    setParties(data);
    setLoading(false);
  };

  useEffect(() => {
    loadParties();
  }, []);

  const filteredParties = parties.filter((party) => {
    const matchesSearch =
      party.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (party.gstin && party.gstin.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (party.phone && party.phone.includes(searchQuery)) ||
      (party.city && party.city.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesType =
      filterType === 'all' ? true : party.type === filterType || party.type === 'both';

    return matchesSearch && matchesType;
  });

  const openNewPartyModal = () => {
    setSelectedParty(null);
    setForm({
      type: 'customer',
      name: '',
      gstin: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: 'Maharashtra',
      pincode: '',
      opening_balance: 0,
    });
    setIsModalOpen(true);
  };

  const openEditPartyModal = (party: Party) => {
    setSelectedParty(party);
    setForm({
      type: party.type,
      name: party.name,
      gstin: party.gstin || '',
      phone: party.phone || '',
      email: party.email || '',
      address: party.address || '',
      city: party.city || '',
      state: party.state || 'Maharashtra',
      pincode: party.pincode || '',
      opening_balance: party.opening_balance,
    });
    setIsModalOpen(true);
  };

  const handleSaveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    await DataService.saveParty({
      id: selectedParty?.id,
      ...form,
      opening_balance: Number(form.opening_balance),
    });
    setIsModalOpen(false);
    loadParties();
  };

  const handleDeleteParty = async (id: string) => {
    if (confirm('Are you sure you want to delete this party?')) {
      await DataService.deleteParty(id);
      loadParties();
    }
  };

  const totalCustomers = parties.filter(p => p.type === 'customer' || p.type === 'both').length;
  const totalSuppliers = parties.filter(p => p.type === 'supplier' || p.type === 'both').length;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Title and Top Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Users className="w-6 h-6 text-sky-600" />
              Party Master
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Manage buyers, suppliers, GSTINs, states, and opening balances.
            </p>
          </div>

          <button
            onClick={openNewPartyModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add New Party</span>
          </button>
        </div>

        {/* Tab Filters */}
        <div className="flex border-b border-slate-200 gap-6 text-sm font-medium">
          <button
            onClick={() => setFilterType('all')}
            className={`pb-3 border-b-2 transition-colors flex items-center gap-2 ${
              filterType === 'all'
                ? 'border-sky-600 text-sky-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>All Parties</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs text-slate-600 font-bold">
              {parties.length}
            </span>
          </button>

          <button
            onClick={() => setFilterType('customer')}
            className={`pb-3 border-b-2 transition-colors flex items-center gap-2 ${
              filterType === 'customer'
                ? 'border-sky-600 text-sky-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>Customers (Buyers)</span>
            <span className="px-2 py-0.5 rounded-full bg-sky-100 text-xs text-sky-700 font-bold">
              {totalCustomers}
            </span>
          </button>

          <button
            onClick={() => setFilterType('supplier')}
            className={`pb-3 border-b-2 transition-colors flex items-center gap-2 ${
              filterType === 'supplier'
                ? 'border-sky-600 text-sky-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>Suppliers (Vendors)</span>
            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-xs text-indigo-700 font-bold">
              {totalSuppliers}
            </span>
          </button>
        </div>

        {/* Party Card / Table Container */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
          {/* Search Bar */}
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search party by name, GSTIN, phone, or city..."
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
                  <th className="px-4 py-3">Party Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">GSTIN / State</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3 text-right">Opening Balance</th>
                  <th className="px-4 py-3 text-right">Ledger & Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredParties.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      No parties found. Add your first customer or supplier above.
                    </td>
                  </tr>
                ) : (
                  filteredParties.map((party) => (
                    <tr key={party.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">{party.name}</div>
                        {party.address && (
                          <div className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3" />
                            <span>
                              {party.address}, {party.city}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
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
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-mono text-xs text-slate-800 font-semibold">
                          {party.gstin || 'URP (No GSTIN)'}
                        </div>
                        <div className="text-xs text-slate-500">{party.state}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        {party.phone && (
                          <div className="flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{party.phone}</span>
                          </div>
                        )}
                        {party.email && <div className="text-slate-400">{party.email}</div>}
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium text-slate-900">
                        {formatCurrency(party.opening_balance)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            href={`/parties/${party.id}/ledger`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-sky-50 text-sky-700 border border-slate-200 rounded-md text-xs font-medium transition"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Ledger</span>
                          </Link>
                          <button
                            onClick={() => openEditPartyModal(party)}
                            className="p-1.5 text-sky-600 hover:bg-sky-50 rounded-lg transition"
                            title="Edit Party"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteParty(party.id)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                            title="Delete Party"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: Add or Edit Party */}
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={selectedParty ? 'Edit Party Details' : 'Add New Customer or Supplier'}
          subtitle="Configure GSTIN, address, state for interstate GST rules, and opening balance"
          maxWidth="2xl"
        >
          <form onSubmit={handleSaveParty} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Party Type *
                </label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as PartyType })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="customer">Customer (Buyer)</option>
                  <option value="supplier">Supplier (Vendor)</option>
                  <option value="both">Both (Customer & Supplier)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Business / Party Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Acme Fabrications Pvt Ltd"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  GSTIN (15-digit GST Number)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                  placeholder="e.g. 27AABCT2345K1Z8"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500 uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  State (Place of Supply) *
                </label>
                <select
                  required
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone / Mobile
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="billing@company.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Billing Address
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Plot 10, Industrial Estate..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  City
                </label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="Pune / Mumbai"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pincode
                </label>
                <input
                  type="text"
                  value={form.pincode}
                  onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                  placeholder="411019"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Opening Balance (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.opening_balance}
                  onChange={(e) => setForm({ ...form, opening_balance: Number(e.target.value) })}
                  placeholder="0.00"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Existing balance prior to app setup (Receivable for customer / Payable for supplier).
                </p>
              </div>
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
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold transition"
              >
                {selectedParty ? 'Update Party' : 'Create Party'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </AppLayout>
  );
}
