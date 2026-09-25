'use client';

import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Item, StockMovement } from '@/types/database';
import { formatCurrency } from '@/lib/gst';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { 
  Package, 
  Plus, 
  ArrowDownToLine, 
  ArrowUpFromLine, 
  History, 
  AlertTriangle, 
  Search, 
  Edit, 
  Trash2,
  CheckCircle,
  Tag
} from 'lucide-react';

export default function ItemsPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'all' | 'low-stock' | 'movements'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  // Modals
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [isStockInModalOpen, setIsStockInModalOpen] = useState(false);
  const [isStockOutModalOpen, setIsStockOutModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);

  // Item Form State
  const [itemForm, setItemForm] = useState({
    name: '',
    sku: '',
    category: 'General',
    unit_of_measure: 'PCS',
    hsn_code: '',
    selling_price: 0,
    cost_price: 0,
    current_stock_qty: 0,
    reorder_threshold: 10,
  });

  // Stock In / Out Form State
  const [movementForm, setMovementForm] = useState({
    itemId: '',
    quantity: 1,
    note: '',
  });

  const loadData = async () => {
    setLoading(true);
    const [fetchedItems, fetchedMovements] = await Promise.all([
      DataService.getItems(),
      DataService.getStockMovements(),
    ]);
    setItems(fetchedItems);
    setMovements(fetchedMovements);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const categories = ['All', ...Array.from(new Set(items.map(i => i.category || 'General')))];

  const filteredItems = items.filter(item => {
    const matchesSearch = 
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.hsn_code && item.hsn_code.includes(searchQuery));
    
    const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;
    const matchesLowStock = activeTab === 'low-stock' ? item.current_stock_qty <= item.reorder_threshold : true;

    return matchesSearch && matchesCategory && matchesLowStock;
  });

  const openNewItemModal = () => {
    setSelectedItem(null);
    setItemForm({
      name: '',
      sku: `SKU-${Date.now().toString().slice(-4)}`,
      category: 'General',
      unit_of_measure: 'PCS',
      hsn_code: '',
      selling_price: 0,
      cost_price: 0,
      current_stock_qty: 0,
      reorder_threshold: 10,
    });
    setIsItemModalOpen(true);
  };

  const openEditItemModal = (item: Item) => {
    setSelectedItem(item);
    setItemForm({
      name: item.name,
      sku: item.sku,
      category: item.category,
      unit_of_measure: item.unit_of_measure,
      hsn_code: item.hsn_code || '',
      selling_price: item.selling_price,
      cost_price: item.cost_price,
      current_stock_qty: item.current_stock_qty,
      reorder_threshold: item.reorder_threshold,
    });
    setIsItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    await DataService.saveItem({
      id: selectedItem?.id,
      ...itemForm,
      selling_price: Number(itemForm.selling_price),
      cost_price: Number(itemForm.cost_price),
      current_stock_qty: Number(itemForm.current_stock_qty),
      reorder_threshold: Number(itemForm.reorder_threshold),
    });
    setIsItemModalOpen(false);
    loadData();
  };

  const handleDeleteItem = async (id: string) => {
    if (confirm('Are you sure you want to delete this item?')) {
      await DataService.deleteItem(id);
      loadData();
    }
  };

  const openStockInModal = (item?: Item) => {
    setMovementForm({
      itemId: item ? item.id : (items[0]?.id || ''),
      quantity: 10,
      note: 'Purchase receipt batch',
    });
    setIsStockInModalOpen(true);
  };

  const handleStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementForm.itemId || movementForm.quantity <= 0) return;
    await DataService.recordStockMovement(
      movementForm.itemId,
      'in',
      Number(movementForm.quantity),
      'purchase_receipt',
      movementForm.note
    );
    setIsStockInModalOpen(false);
    loadData();
  };

  const openStockOutModal = (item?: Item) => {
    setMovementForm({
      itemId: item ? item.id : (items[0]?.id || ''),
      quantity: 5,
      note: 'Manual shopfloor dispatch',
    });
    setIsStockOutModalOpen(true);
  };

  const handleStockOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementForm.itemId || movementForm.quantity <= 0) return;
    await DataService.recordStockMovement(
      movementForm.itemId,
      'out',
      Number(movementForm.quantity),
      'manual_adjustment',
      movementForm.note
    );
    setIsStockOutModalOpen(false);
    loadData();
  };

  const lowStockCount = items.filter(i => i.current_stock_qty <= i.reorder_threshold).length;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Page Title & Main Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Package className="w-6 h-6 text-sky-600" />
              Item Master & Stock
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Manage inventory, record purchase receipts (stock-in), dispatch adjustments, and audit movements.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={() => openStockInModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>Stock In (Receipt)</span>
            </button>
            <button
              onClick={() => openStockOutModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <ArrowUpFromLine className="w-4 h-4" />
              <span>Stock Out (Manual)</span>
            </button>
            <button
              onClick={openNewItemModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add New Item</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 gap-6 text-sm font-medium">
          <button
            onClick={() => setActiveTab('all')}
            className={`pb-3 border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'all'
                ? 'border-sky-600 text-sky-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>All Items</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs text-slate-600 font-bold">
              {items.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('low-stock')}
            className={`pb-3 border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'low-stock'
                ? 'border-rose-600 text-rose-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <AlertTriangle className="w-4 h-4 text-rose-500" />
            <span>Low Stock Alert</span>
            {lowStockCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-xs text-rose-700 font-bold">
                {lowStockCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('movements')}
            className={`pb-3 border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'movements'
                ? 'border-sky-600 text-sky-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <History className="w-4 h-4 text-slate-500" />
            <span>Stock Movement History</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs text-slate-600 font-bold">
              {movements.length}
            </span>
          </button>
        </div>

        {/* Tab 1 & 2: Items Table (All or Low Stock) */}
        {activeTab !== 'movements' && (
          <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
            {/* Search & Category Filter Bar */}
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between bg-slate-50/50">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  placeholder="Search item name, SKU, or HSN code..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 font-medium">Category:</span>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Item Details</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">HSN Code</th>
                    <th className="px-4 py-3 text-right">Selling Price</th>
                    <th className="px-4 py-3 text-right">Current Stock</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                        No items found matching your criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const isLowStock = item.current_stock_qty <= item.reorder_threshold;
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3.5">
                            <div className="font-semibold text-slate-900">{item.name}</div>
                            <div className="text-xs text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                              <Tag className="w-3 h-3" />
                              <span>{item.sku}</span>
                              <span>•</span>
                              <span>UOM: {item.unit_of_measure}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-xs font-medium">
                              {item.category || 'General'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                            {item.hsn_code || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-right font-medium text-slate-900">
                            {formatCurrency(item.selling_price)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold">
                            <span className={isLowStock ? 'text-rose-600' : 'text-slate-900'}>
                              {item.current_stock_qty} {item.unit_of_measure}
                            </span>
                            <div className="text-[11px] text-slate-400 font-normal">
                              Reorder at {item.reorder_threshold}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            {isLowStock ? (
                              <Badge variant="danger">Low Stock</Badge>
                            ) : (
                              <Badge variant="success">In Stock</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => openStockInModal(item)}
                                title="Stock In"
                                className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                              >
                                <ArrowDownToLine className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => openStockOutModal(item)}
                                title="Stock Out"
                                className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition"
                              >
                                <ArrowUpFromLine className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => openEditItemModal(item)}
                                title="Edit Item"
                                className="p-1.5 text-sky-600 hover:bg-sky-50 rounded-lg transition"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteItem(item.id)}
                                title="Delete Item"
                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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
        )}

        {/* Tab 3: Stock Movement History Table */}
        {activeTab === 'movements' && (
          <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h2 className="text-sm font-semibold text-slate-800">
                Audit Trail & Stock Movements
              </h2>
              <span className="text-xs text-slate-500">
                Includes purchase receipts, manual adjustments, and invoice dispatches
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Movement Type</th>
                    <th className="px-4 py-3 text-right">Quantity</th>
                    <th className="px-4 py-3">Reference / Reason</th>
                    <th className="px-4 py-3">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {movements.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        No stock movement logs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    movements.map((mov) => {
                      const isIn = mov.type === 'in';
                      return (
                        <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {new Date(mov.created_at || '').toLocaleString('en-IN', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {mov.item?.name || 'Item ID: ' + mov.item_id.substring(0, 8)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                isIn
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              {isIn ? (
                                <>
                                  <ArrowDownToLine className="w-3 h-3" /> Stock In
                                </>
                              ) : (
                                <>
                                  <ArrowUpFromLine className="w-3 h-3" /> Stock Out
                                </>
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold">
                            <span className={isIn ? 'text-emerald-600' : 'text-amber-600'}>
                              {isIn ? `+${mov.quantity}` : `-${mov.quantity}`} {mov.item?.unit_of_measure || ''}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 uppercase font-medium">
                            {mov.reference_type.replace('_', ' ')}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {mov.note || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal: Create or Edit Item */}
        <Modal
          isOpen={isItemModalOpen}
          onClose={() => setIsItemModalOpen(false)}
          title={selectedItem ? 'Edit Item' : 'Add New Item to Master'}
          subtitle="Configure SKU, category, units, tax HSN, and inventory parameters"
          maxWidth="2xl"
        >
          <form onSubmit={handleSaveItem} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item / Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={itemForm.name}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  placeholder="e.g. Hex Bolt High Tensile M10x50"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  SKU (Item Code) *
                </label>
                <input
                  type="text"
                  required
                  value={itemForm.sku}
                  onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })}
                  placeholder="e.g. FAST-BOLT-M10"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category
                </label>
                <input
                  type="text"
                  value={itemForm.category}
                  onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                  placeholder="e.g. Fasteners, Raw Materials, Bearings"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Unit of Measure (UOM) *
                </label>
                <select
                  value={itemForm.unit_of_measure}
                  onChange={(e) => setItemForm({ ...itemForm, unit_of_measure: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="PCS">PCS (Pieces)</option>
                  <option value="KGS">KGS (Kilograms)</option>
                  <option value="MTR">MTR (Meters)</option>
                  <option value="BOX">BOX (Boxes)</option>
                  <option value="LTR">LTR (Liters)</option>
                  <option value="SET">SET (Sets)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  HSN / SAC Code
                </label>
                <input
                  type="text"
                  value={itemForm.hsn_code}
                  onChange={(e) => setItemForm({ ...itemForm, hsn_code: e.target.value })}
                  placeholder="e.g. 73181500"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Selling Price (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={itemForm.selling_price}
                  onChange={(e) => setItemForm({ ...itemForm, selling_price: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cost Price (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={itemForm.cost_price}
                  onChange={(e) => setItemForm({ ...itemForm, cost_price: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Initial / Current Stock Qty *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={itemForm.current_stock_qty}
                  onChange={(e) => setItemForm({ ...itemForm, current_stock_qty: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reorder Threshold Qty *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={itemForm.reorder_threshold}
                  onChange={(e) => setItemForm({ ...itemForm, reorder_threshold: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  System alerts you when stock drops to or below this level.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsItemModalOpen(false)}
                className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-semibold transition"
              >
                {selectedItem ? 'Update Item' : 'Create Item'}
              </button>
            </div>
          </form>
        </Modal>

        {/* Modal: Stock In (Purchase Receipt) */}
        <Modal
          isOpen={isStockInModalOpen}
          onClose={() => setIsStockInModalOpen(false)}
          title="Record Stock-In (Purchase Receipt)"
          subtitle="Increase inventory level and log an incoming batch entry"
        >
          <form onSubmit={handleStockIn} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Item *
              </label>
              <select
                required
                value={movementForm.itemId}
                onChange={(e) => setMovementForm({ ...movementForm, itemId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.sku}) — Current: {i.current_stock_qty} {i.unit_of_measure}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Quantity to Add *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={movementForm.quantity}
                onChange={(e) => setMovementForm({ ...movementForm, quantity: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Note / Supplier Reference / PO Number
              </label>
              <input
                type="text"
                value={movementForm.note}
                onChange={(e) => setMovementForm({ ...movementForm, note: e.target.value })}
                placeholder="e.g. Received from Jindal Alloys, Invoice #9981"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsStockInModalOpen(false)}
                className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition"
              >
                Add Stock
              </button>
            </div>
          </form>
        </Modal>

        {/* Modal: Stock Out (Manual Adjustment) */}
        <Modal
          isOpen={isStockOutModalOpen}
          onClose={() => setIsStockOutModalOpen(false)}
          title="Record Stock-Out (Manual Adjustment)"
          subtitle="Decrease inventory level (for samples, shopfloor usage, or wastage)"
        >
          <form onSubmit={handleStockOut} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Item *
              </label>
              <select
                required
                value={movementForm.itemId}
                onChange={(e) => setMovementForm({ ...movementForm, itemId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.sku}) — Available: {i.current_stock_qty} {i.unit_of_measure}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Quantity to Deduct *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={movementForm.quantity}
                onChange={(e) => setMovementForm({ ...movementForm, quantity: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason / Note *
              </label>
              <input
                type="text"
                required
                value={movementForm.note}
                onChange={(e) => setMovementForm({ ...movementForm, note: e.target.value })}
                placeholder="e.g. Quality testing sample, broken unit, shopfloor transfer"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsStockOutModalOpen(false)}
                className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold transition"
              >
                Deduct Stock
              </button>
            </div>
          </form>
        </Modal>
      </div>
    </AppLayout>
  );
}
