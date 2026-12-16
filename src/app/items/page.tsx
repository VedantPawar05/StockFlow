'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppLayout, useWorkspace } from '@/components/layout/AppLayout';
import { DataService } from '@/lib/storage';
import { Item, Party, StockMovement } from '@/types/database';
import { formatCurrency, GST_RATES } from '@/lib/gst';
import { hasPermission } from '@/lib/rbac';
import { validateNonNegativeNumber, validatePositiveNumber } from '@/lib/validation';
import { Badge } from '@/components/ui/Badge';
import { KpiCard } from '@/components/ui/KpiCard';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Pagination } from '@/components/ui/Pagination';
import { useToast } from '@/components/ui/Toast';

const PAGE_SIZE = 10;

function getStockStatus(item: Item): 'In Stock' | 'Low Stock' | 'Out of Stock' {
  if (item.current_stock_qty <= 0) return 'Out of Stock';
  if (item.current_stock_qty <= item.reorder_threshold) return 'Low Stock';
  return 'In Stock';
}

function ItemsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { workspace, refreshWorkspace } = useWorkspace();
  const { showToast } = useToast();
  const canEditInventory = hasPermission(workspace?.profile?.role, 'manage_inventory');

  const [items, setItems] = useState<Item[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [categories, setCategories] = useState<string[]>([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    totalStockValue: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
  });
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [totalMovements, setTotalMovements] = useState(0);
  const [modalItems, setModalItems] = useState<Item[]>([]);
  const [suppliers, setSuppliers] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Tabs & Filters synced with URL
  const urlTabParam = searchParams.get('tab');
  const initialTab: 'all' | 'low' | 'history' =
    urlTabParam === 'low' || urlTabParam === 'history' ? urlTabParam : 'all';

  const [activeTab, setActiveTab] = useState<'all' | 'low' | 'history'>(initialTab);
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get('q') || '');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'created_at' | 'name' | 'sku' | 'current_stock_qty' | 'selling_price'>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [movementSearch, setMovementSearch] = useState('');
  const [debouncedMovementSearch, setDebouncedMovementSearch] = useState('');
  const [movementTypeFilter, setMovementTypeFilter] = useState<'all' | 'in' | 'out'>('all');
  const [page, setPage] = useState(1);
  const [movementPage, setMovementPage] = useState(1);

  // Modals
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [viewItem, setViewItem] = useState<Item | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);
  const [isStockInModalOpen, setIsStockInModalOpen] = useState(false);
  const [isStockOutModalOpen, setIsStockOutModalOpen] = useState(false);

  const [itemForm, setItemForm] = useState({
    name: '',
    sku: '',
    category: 'General',
    unit_of_measure: 'PCS',
    hsn_code: '',
    gst_rate: 18,
    selling_price: 0,
    cost_price: 0,
    current_stock_qty: 0,
    reorder_threshold: 15,
    is_active: true,
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [movementForm, setMovementForm] = useState({
    itemId: '',
    partyId: '',
    quantity: 1,
    unitCost: '',
    referenceNo: '',
    warehouseShed: 'Main Warehouse',
    note: '',
  });
  const [movementError, setMovementError] = useState('');

  // Sync tab with URL changes (supports browser back/forward)
  useEffect(() => {
    const param = searchParams.get('tab');
    const resolved: 'all' | 'low' | 'history' =
      param === 'low' || param === 'history' ? param : 'all';
    setActiveTab(resolved);
    const qParam = searchParams.get('q');
    if (qParam !== null) {
      setSearchQuery(qParam);
      setDebouncedQuery(qParam);
    }
  }, [searchParams]);

  // Debounce search inputs to avoid querying on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedMovementSearch(movementSearch);
    }, 250);
    return () => clearTimeout(timer);
  }, [movementSearch]);

  const handleTabChange = (nextTab: 'all' | 'low' | 'history') => {
    setActiveTab(nextTab);
    setPage(1);
    setMovementPage(1);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('action');
    params.delete('itemId');
    if (nextTab === 'all') params.delete('tab');
    else params.set('tab', nextTab);
    const qs = params.toString();
    router.push(qs ? `/items?${qs}` : '/items', { scroll: false });
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [itemsPage, movementsPage] = await Promise.all([
        DataService.getItemsPage({
          page: activeTab === 'history' ? 1 : page,
          pageSize: PAGE_SIZE,
          q: activeTab === 'all' ? debouncedQuery : '',
          category: activeTab === 'all' ? categoryFilter : 'all',
          status: activeTab === 'low' ? 'LowOrOut' : activeTab === 'all' ? statusFilter : 'all',
          sortBy: activeTab === 'low' ? 'current_stock_qty' : sortBy,
          sortDir: activeTab === 'low' ? 'asc' : sortDir,
        }),
        DataService.getStockMovementsPage({
          page: activeTab === 'history' ? movementPage : 1,
          pageSize: PAGE_SIZE,
          type: movementTypeFilter === 'all' ? undefined : movementTypeFilter,
          q: debouncedMovementSearch,
        }),
      ]);
      setItems(itemsPage.items);
      setTotalItems(itemsPage.total);
      setCategories(itemsPage.categories);
      setSummary(itemsPage.summary);
      setMovements(movementsPage.movements);
      setTotalMovements(movementsPage.total);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    page,
    debouncedQuery,
    categoryFilter,
    statusFilter,
    sortBy,
    sortDir,
    movementPage,
    movementTypeFilter,
    debouncedMovementSearch,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const ensureModalOptions = useCallback(async (preferredItem?: Item) => {
    const [activeItems, supplierList] = await Promise.all([
      modalItems.length > 0 ? Promise.resolve(modalItems) : DataService.getItems(true),
      suppliers.length > 0 ? Promise.resolve(suppliers) : DataService.getParties('supplier', true),
    ]);
    let mergedItems = activeItems;
    if (preferredItem && !activeItems.some((i) => i.id === preferredItem.id)) {
      mergedItems = [preferredItem, ...activeItems];
    }
    setModalItems(mergedItems);
    setSuppliers(supplierList);
    return mergedItems;
  }, [modalItems, suppliers]);

  const openNewItemModal = useCallback(() => {
    if (!canEditInventory) {
      showToast('You do not have permission to add items.', 'error');
      return;
    }
    setEditingItem(null);
    setFormError('');
    setItemForm({
      name: '',
      sku: `SKU-${Date.now().toString().slice(-5)}`,
      category: workspace?.settings?.default_category || 'General',
      unit_of_measure: workspace?.settings?.default_uom || 'PCS',
      hsn_code: '',
      gst_rate: workspace?.settings?.default_gst_rate ?? 18,
      selling_price: 0,
      cost_price: 0,
      current_stock_qty: 0,
      reorder_threshold: workspace?.settings?.default_low_stock_threshold ?? 15,
      is_active: true,
    });
    setIsItemModalOpen(true);
  }, [canEditInventory, showToast, workspace?.settings]);

  const openStockInModal = useCallback(
    async (item?: Item) => {
      if (!canEditInventory) {
        showToast('You do not have permission to record stock movements.', 'error');
        return;
      }
      setMovementError('');
      try {
        const available = await ensureModalOptions(item);
        const target = item || available[0] || items[0];
        setMovementForm({
          itemId: target?.id || '',
          partyId: '',
          quantity: 10,
          unitCost: target ? String(target.cost_price) : '',
          referenceNo: '',
          warehouseShed: 'Main Warehouse',
          note: '',
        });
        setIsStockInModalOpen(true);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Failed to load items.', 'error');
      }
    },
    [canEditInventory, ensureModalOptions, items, showToast]
  );

  const openStockOutModal = useCallback(
    async (item?: Item) => {
      if (!canEditInventory) {
        showToast('You do not have permission to record stock movements.', 'error');
        return;
      }
      setMovementError('');
      try {
        const available = await ensureModalOptions(item);
        const target = item || available[0] || items[0];
        setMovementForm({
          itemId: target?.id || '',
          partyId: '',
          quantity: 1,
          unitCost: '',
          referenceNo: '',
          warehouseShed: 'Main Warehouse',
          note: '',
        });
        setIsStockOutModalOpen(true);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Failed to load items.', 'error');
      }
    },
    [canEditInventory, ensureModalOptions, items, showToast]
  );

  // Handle deep-link ?action=add|stock-in|stock-out&itemId=... (clear action params to prevent reopen loop)
  useEffect(() => {
    if (loading) return;
    const action = searchParams.get('action');
    if (!action) return;
    const itemIdParam = searchParams.get('itemId');
    const targetItem = itemIdParam ? items.find((i) => i.id === itemIdParam) : undefined;
    if (action === 'add') void openNewItemModal();
    else if (action === 'stock-in') void openStockInModal(targetItem);
    else if (action === 'stock-out') void openStockOutModal(targetItem);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('action');
    params.delete('itemId');
    const qs = params.toString();
    router.replace(qs ? `/items?${qs}` : '/items', { scroll: false });
  }, [loading, searchParams, items, openNewItemModal, openStockInModal, openStockOutModal, router]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, categoryFilter, statusFilter, sortBy, sortDir]);

  useEffect(() => {
    setMovementPage(1);
  }, [debouncedMovementSearch, movementTypeFilter]);

  const openEditItemModal = (item: Item) => {
    setEditingItem(item);
    setFormError('');
    setItemForm({
      name: item.name,
      sku: item.sku,
      category: item.category,
      unit_of_measure: item.unit_of_measure,
      hsn_code: item.hsn_code || '',
      gst_rate: item.gst_rate ?? 18,
      selling_price: item.selling_price,
      cost_price: item.cost_price,
      current_stock_qty: item.current_stock_qty,
      reorder_threshold: item.reorder_threshold,
      is_active: item.is_active ?? true,
    });
    setIsItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!itemForm.name.trim() || !itemForm.sku.trim()) {
      setFormError('Item name and SKU are required.');
      return;
    }
    const priceErr =
      validateNonNegativeNumber(Number(itemForm.selling_price), 'Selling price') ||
      validateNonNegativeNumber(Number(itemForm.cost_price), 'Cost price') ||
      validateNonNegativeNumber(Number(itemForm.reorder_threshold), 'Reorder threshold');
    if (priceErr) {
      setFormError(priceErr);
      return;
    }
    if (!editingItem && Number(itemForm.current_stock_qty) < 0) {
      setFormError('Initial stock quantity cannot be negative.');
      return;
    }

    setSaving(true);
    try {
      await DataService.saveItem({
        id: editingItem?.id,
        name: itemForm.name,
        sku: itemForm.sku,
        category: itemForm.category || 'General',
        unit_of_measure: itemForm.unit_of_measure,
        hsn_code: itemForm.hsn_code,
        gst_rate: Number(itemForm.gst_rate),
        selling_price: Number(itemForm.selling_price),
        cost_price: Number(itemForm.cost_price),
        current_stock_qty: Number(itemForm.current_stock_qty),
        reorder_threshold: Number(itemForm.reorder_threshold),
        is_active: itemForm.is_active,
      });
      setIsItemModalOpen(false);
      setModalItems([]);
      showToast(editingItem ? 'SKU updated in PostgreSQL.' : 'New SKU added to inventory.');
      await Promise.all([loadData(), refreshWorkspace()]);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await DataService.deleteItem(deleteTarget.id);
    setModalItems([]);
    showToast(`Deleted ${deleteTarget.name}.`);
    await Promise.all([loadData(), refreshWorkspace()]);
  };

  const handleStockInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMovementError('');
    const qtyErr = validatePositiveNumber(Number(movementForm.quantity), 'Quantity');
    if (qtyErr) {
      setMovementError(qtyErr);
      return;
    }
    if (movementForm.unitCost !== '' && Number(movementForm.unitCost) < 0) {
      setMovementError('Unit cost cannot be negative.');
      return;
    }
    setSaving(true);
    try {
      await DataService.recordStockMovement({
        itemId: movementForm.itemId,
        type: 'in',
        quantity: Number(movementForm.quantity),
        referenceType: 'purchase_receipt',
        partyId: movementForm.partyId || null,
        unitCost: movementForm.unitCost ? Number(movementForm.unitCost) : null,
        referenceNo: movementForm.referenceNo || null,
        warehouseShed: movementForm.warehouseShed || 'Main Warehouse',
        note: movementForm.note || 'Stock In GRN receipt',
      });
      setIsStockInModalOpen(false);
      setModalItems([]);
      showToast('Stock In recorded and inventory updated.');
      await Promise.all([loadData(), refreshWorkspace()]);
    } catch (err: unknown) {
      setMovementError(err instanceof Error ? err.message : 'Failed to record Stock In.');
    } finally {
      setSaving(false);
    }
  };

  const handleStockOutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMovementError('');
    const qtyErr = validatePositiveNumber(Number(movementForm.quantity), 'Quantity');
    if (qtyErr) {
      setMovementError(qtyErr);
      return;
    }
    if (!movementForm.note.trim()) {
      setMovementError('Reason / note is required for manual Stock Out.');
      return;
    }

    const selected = modalItems.find((i) => i.id === movementForm.itemId) || items.find((i) => i.id === movementForm.itemId);
    const allowNeg = workspace?.settings?.allow_negative_stock ?? false;
    if (selected && !allowNeg && Number(movementForm.quantity) > selected.current_stock_qty) {
      setMovementError(
        `Insufficient stock: available ${selected.current_stock_qty} ${selected.unit_of_measure}, requested ${movementForm.quantity}.`
      );
      return;
    }

    if (movementForm.unitCost !== '' && Number(movementForm.unitCost) < 0) {
      setMovementError('Unit cost cannot be negative.');
      return;
    }
    setSaving(true);
    try {
      await DataService.recordStockMovement({
        itemId: movementForm.itemId,
        type: 'out',
        quantity: Number(movementForm.quantity),
        referenceType: 'manual_adjustment',
        referenceNo: movementForm.referenceNo || null,
        warehouseShed: movementForm.warehouseShed || 'Main Warehouse',
        note: movementForm.note.trim(),
      });
      setIsStockOutModalOpen(false);
      setModalItems([]);
      showToast('Stock Out recorded and inventory updated.');
      await Promise.all([loadData(), refreshWorkspace()]);
    } catch (err: unknown) {
      setMovementError(err instanceof Error ? err.message : 'Failed to record Stock Out.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Screen Header */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded p-gutter-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <h2 className="font-headline text-headline-lg text-light-on-surface">
              Inventory Management
            </h2>
            <span className="font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container-low border border-border-subtle text-light-on-surface-variant">
              {categories.length} Categories
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            Manage industrial SKUs, HSN classifications, reorder thresholds, and live stock
            movements.
          </p>
        </div>

        {canEditInventory && (
          <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              disabled={summary.totalCount === 0}
              onClick={() => openStockInModal()}
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm bg-light-surface-container-lowest text-light-on-surface rounded border border-border-strong font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-title-md text-light-secondary">
                south_west
              </span>
              <span>Stock In</span>
            </button>

            <button
              type="button"
              disabled={summary.totalCount === 0}
              onClick={() => openStockOutModal()}
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm bg-light-surface-container-lowest text-light-on-surface rounded border border-border-strong font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-title-md text-light-primary">
                north_east
              </span>
              <span>Stock Out</span>
            </button>

            <button
              type="button"
              onClick={openNewItemModal}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded border border-light-primary font-label text-label-lg hover:bg-light-primary-container"
            >
              <span className="material-symbols-outlined text-title-md">add_box</span>
              <span>Add Item</span>
            </button>
          </div>
        )}
      </section>

      {/* 4 Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch">
        <KpiCard
          label="Total Items"
          value={summary.totalCount}
          subtext={`${categories.length} industrial categories`}
          badgeText="Active SKUs"
          badgeTone="success"
          icon="category"
          iconTone="primary"
        />
        <KpiCard
          label="Total Stock Value"
          value={formatCurrency(summary.totalStockValue)}
          subtext="Cost valuation"
          badgeText="Live"
          badgeTone="success"
          icon="inventory_2"
          iconTone="success"
        />
        <KpiCard
          label="Low Stock Items"
          value={summary.lowStockCount}
          subtext="At or below reorder point"
          badgeText={summary.lowStockCount > 0 ? 'Action needed' : 'Healthy'}
          badgeTone={summary.lowStockCount > 0 ? 'warning' : 'success'}
          icon="warning"
          iconTone="warning"
          valueTone={summary.lowStockCount > 0 ? 'warning' : 'default'}
        />
        <KpiCard
          label="Out of Stock Items"
          value={summary.outOfStockCount}
          subtext="Zero available units"
          badgeText={summary.outOfStockCount > 0 ? 'Restock urgent' : 'Clear'}
          badgeTone={summary.outOfStockCount > 0 ? 'danger' : 'success'}
          icon="error"
          iconTone="danger"
          valueTone={summary.outOfStockCount > 0 ? 'danger' : 'default'}
        />
      </section>

      {error && (
        <div className="p-gutter-md rounded bg-danger-container text-on-danger-container font-body text-body-sm">
          {error}
        </div>
      )}

      {/* Main Inventory Ledger Card */}
      <section className="bg-light-surface-container-lowest border border-border-subtle rounded flex flex-col">
        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Inventory Views"
          className="px-gutter-lg pt-gutter-sm border-b border-border-subtle flex flex-wrap items-center gap-gutter-md bg-light-surface-container-low"
        >
          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'all'}
            onClick={() => handleTabChange('all')}
            className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg transition-colors ${
              activeTab === 'all'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span>All Items</span>
            <span className="font-label text-label-sm px-gutter-xs rounded-sm bg-light-surface-container border border-border-subtle text-light-on-surface tabular-nums">
              {summary.totalCount}
            </span>
          </button>

          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'low'}
            onClick={() => handleTabChange('low')}
            className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg transition-colors ${
              activeTab === 'low'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span>Low Stock Alert</span>
            <span className="font-label text-label-sm px-gutter-xs rounded-sm bg-warning-container text-on-warning-container tabular-nums">
              {summary.lowStockCount}
            </span>
          </button>

          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'history'}
            onClick={() => handleTabChange('history')}
            className={`pb-gutter-sm pt-gutter-xs border-b-2 flex items-center gap-gutter-xs font-label text-label-lg transition-colors ${
              activeTab === 'history'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span>Stock Movement History</span>
            <span className="font-label text-label-sm px-gutter-xs rounded-sm bg-light-surface-container border border-border-subtle text-light-on-surface-variant tabular-nums">
              {totalMovements}
            </span>
          </button>
        </div>

        {/* Panel 1: All Items */}
        {activeTab === 'all' && (
          <div className="flex flex-col">
            <div className="p-gutter-md lg:px-gutter-lg border-b border-border-subtle flex flex-col lg:flex-row lg:items-center lg:justify-between gap-gutter-sm">
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-gutter-sm flex-1">
                <div className="flex items-center gap-gutter-sm bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs flex-1 min-w-[200px] max-w-md focus-within:border-light-primary">
                  <span className="material-symbols-outlined text-title-md text-light-on-surface-variant">
                    search
                  </span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by item name, SKU, or HSN..."
                    className="w-full bg-transparent border-0 p-0 text-body-sm font-body text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
                >
                  <option value="all">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by stock status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
                >
                  <option value="all">All Stock Statuses</option>
                  <option value="In Stock">In Stock</option>
                  <option value="Low Stock">Low Stock</option>
                  <option value="Out of Stock">Out of Stock</option>
                </select>

                <select
                  aria-label="Sort inventory items"
                  value={`${sortBy}:${sortDir}`}
                  onChange={(e) => {
                    const [col, dir] = e.target.value.split(':') as [
                      'created_at' | 'name' | 'sku' | 'current_stock_qty' | 'selling_price',
                      'asc' | 'desc',
                    ];
                    setSortBy(col);
                    setSortDir(dir);
                  }}
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
                >
                  <option value="created_at:desc">Newest First</option>
                  <option value="name:asc">Name (A-Z)</option>
                  <option value="current_stock_qty:asc">Stock (Low-High)</option>
                  <option value="current_stock_qty:desc">Stock (High-Low)</option>
                  <option value="selling_price:desc">Price (High-Low)</option>
                </select>
              </div>

              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                Showing {totalItems} {totalItems === 1 ? 'item' : 'items'}
              </span>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-light-surface-container-low border-b border-border-subtle">
                  <tr>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Item Name
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      SKU
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Category
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      HSN Code
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Available Stock
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Unit
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Selling Price
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Cost Price
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Stock Status
                    </th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={10}
                        className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                      >
                        Loading inventory items...
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={10}
                        className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                      >
                        No items found. Add an item or clear active filters.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => {
                      const status = getStockStatus(item);
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change"
                        >
                          <td className="px-gutter-sm py-gutter-sm font-title text-title-sm text-light-on-surface">
                            <div className="flex items-center gap-gutter-xs">
                              <span>{item.name}</span>
                              {item.is_active === false && (
                                <span className="font-label text-label-sm uppercase px-gutter-xs rounded-sm bg-light-surface-container border border-border-subtle text-light-on-surface-variant">
                                  Inactive
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-mono text-mono-sm text-light-on-surface-variant">
                            {item.sku}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-body text-body-sm text-light-on-surface">
                            {item.category}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-mono text-mono-sm text-light-on-surface-variant">
                            {item.hsn_code || '—'}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap">
                            <span
                              className={`font-mono text-mono-sm tabular-nums ${
                                status === 'Out of Stock'
                                  ? 'text-danger'
                                  : status === 'Low Stock'
                                  ? 'text-warning'
                                  : 'text-light-on-surface'
                              }`}
                            >
                              {item.current_stock_qty}
                            </span>
                          </td>
                          <td className="px-gutter-sm py-gutter-sm whitespace-nowrap font-body text-body-sm text-light-on-surface-variant">
                            {item.unit_of_measure}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap font-mono text-mono-sm text-light-on-surface tabular-nums">
                            {formatCurrency(item.selling_price)}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {formatCurrency(item.cost_price)}
                          </td>
                          <td className="px-gutter-sm py-gutter-sm whitespace-nowrap">
                            <Badge
                              variant={
                                status === 'In Stock'
                                  ? 'success'
                                  : status === 'Low Stock'
                                  ? 'warning'
                                  : 'danger'
                              }
                            >
                              {status}
                            </Badge>
                          </td>
                          <td className="px-gutter-sm py-gutter-sm text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-gutter-xs">
                              <button
                                type="button"
                                title="View Item"
                                onClick={() => setViewItem(item)}
                                className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container"
                              >
                                <span className="material-symbols-outlined text-title-sm">
                                  visibility
                                </span>
                              </button>
                              {canEditInventory && (
                                <>
                                  <button
                                    type="button"
                                    title="Edit Item"
                                    onClick={() => openEditItemModal(item)}
                                    className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container"
                                  >
                                    <span className="material-symbols-outlined text-title-sm">edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    title="Delete Item"
                                    onClick={() => setDeleteTarget(item)}
                                    className="p-gutter-xs rounded text-light-on-surface-variant hover:text-danger hover:bg-danger-container"
                                  >
                                    <span className="material-symbols-outlined text-title-sm">
                                      delete
                                    </span>
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={page}
              pageSize={PAGE_SIZE}
              totalItems={totalItems}
              itemLabel="items"
              onPageChange={setPage}
            />
          </div>
        )}

        {/* Panel 2: Low Stock Alert */}
        {activeTab === 'low' && (
          <div className="flex flex-col">
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-light-surface-container-low border-b border-border-subtle">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Item Name
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      SKU
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Available
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Reorder Threshold
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Status
                    </th>
                    {canEditInventory && (
                      <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                        Replenish
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={canEditInventory ? 6 : 5}
                        className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                      >
                        Loading low-stock items...
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canEditInventory ? 6 : 5}
                        className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                      >
                        All inventory SKUs are above reorder thresholds.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => {
                      const isOut = item.current_stock_qty <= 0;
                      return (
                        <tr key={item.id} className="hover:bg-light-surface-container-low">
                          <td className="px-gutter-md py-gutter-sm font-title text-title-sm text-light-on-surface">
                            {item.name}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant">
                            {item.sku}
                          </td>
                          <td
                            className={`px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums ${
                              isOut ? 'text-danger' : 'text-warning'
                            }`}
                          >
                            {item.current_stock_qty} {item.unit_of_measure}
                          </td>
                          <td className="px-gutter-md py-gutter-sm text-right font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                            {item.reorder_threshold} {item.unit_of_measure}
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <Badge variant={isOut ? 'danger' : 'warning'}>
                              {isOut ? 'Out of Stock' : 'Low Stock'}
                            </Badge>
                          </td>
                          {canEditInventory && (
                            <td className="px-gutter-md py-gutter-sm text-right">
                              <button
                                type="button"
                                onClick={() => openStockInModal(item)}
                                className={`px-gutter-sm py-gutter-xs rounded font-label text-label-md border ${
                                  isOut
                                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                                    : 'bg-light-surface-container-low text-light-on-surface border-border-strong hover:border-light-primary'
                                }`}
                              >
                                Stock In
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              pageSize={PAGE_SIZE}
              totalItems={totalItems}
              itemLabel="low stock items"
              onPageChange={setPage}
            />
          </div>
        )}

        {/* Panel 3: Stock Movement History */}
        {activeTab === 'history' && (
          <div className="flex flex-col">
            <div className="p-gutter-md lg:px-gutter-lg border-b border-border-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm flex-1">
                <div className="flex items-center gap-gutter-sm bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs flex-1 max-w-md focus-within:border-light-primary">
                  <span className="material-symbols-outlined text-title-md text-light-on-surface-variant">
                    search
                  </span>
                  <input
                    type="search"
                    value={movementSearch}
                    onChange={(e) => setMovementSearch(e.target.value)}
                    placeholder="Search reference #, item name, or note..."
                    className="w-full bg-transparent border-0 p-0 text-body-sm font-body text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter stock movements by type"
                  value={movementTypeFilter}
                  onChange={(e) => setMovementTypeFilter(e.target.value as 'all' | 'in' | 'out')}
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
                >
                  <option value="all">All Movements</option>
                  <option value="in">Stock In Only</option>
                  <option value="out">Stock Out Only</option>
                </select>
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                Showing {totalMovements} {totalMovements === 1 ? 'movement' : 'movements'}
              </span>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="bg-light-surface-container-low border-b border-border-subtle">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Date
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Reference #
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Item / SKU
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Movement
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant text-right">
                      Quantity
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-md uppercase text-light-on-surface-variant">
                      Shed / Note
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                      >
                        Loading stock movements...
                      </td>
                    </tr>
                  ) : movements.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-gutter-md py-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant"
                      >
                        No stock movement records found.
                      </td>
                    </tr>
                  ) : (
                    movements.map((mov) => {
                      const isIn = mov.type === 'in';
                      return (
                        <tr key={mov.id} className="hover:bg-light-surface-container-low">
                          <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                            {mov.created_at
                              ? new Date(mov.created_at).toLocaleDateString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : '—'}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                            {mov.reference_no || mov.reference_type.replace('_', ' ').toUpperCase()}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface">
                            {mov.item?.name || mov.item_id}
                          </td>
                          <td className="px-gutter-md py-gutter-sm">
                            <Badge variant={isIn ? 'success' : 'danger'}>
                              {isIn ? 'Stock In' : 'Stock Out'}
                            </Badge>
                          </td>
                          <td
                            className={`px-gutter-md py-gutter-sm text-right font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                              isIn ? 'text-success' : 'text-danger'
                            }`}
                          >
                            {isIn ? `+${mov.quantity}` : `-${mov.quantity}`}{' '}
                            {mov.item?.unit_of_measure || ''}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant">
                            {mov.warehouse_shed || 'Main Warehouse'}
                            {mov.note ? ` · ${mov.note}` : ''}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={movementPage}
              pageSize={PAGE_SIZE}
              totalItems={totalMovements}
              itemLabel="movements"
              onPageChange={setMovementPage}
            />
          </div>
        )}
      </section>

      {/* Modal: Add / Edit Item */}
      <Modal
        isOpen={isItemModalOpen}
        onClose={() => setIsItemModalOpen(false)}
        title={editingItem ? 'Edit SKU Details' : 'Add New Inventory Item'}
        subtitle="Configure SKU, category, HSN, GST rate, pricing, and reorder threshold."
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveItem} className="flex flex-col gap-gutter-md">
          {formError && (
            <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">Item Name *</label>
              <input
                type="text"
                required
                value={itemForm.name}
                onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                placeholder="e.g. SS-304 Seamless Pipe 50mm"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">SKU *</label>
              <input
                type="text"
                required
                value={itemForm.sku}
                onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value.toUpperCase() })}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono uppercase text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">Category *</label>
              <input
                type="text"
                list="stockflow-categories"
                required
                value={itemForm.category}
                onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                placeholder="e.g. Pipes & Tubes"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              />
              <datalist id="stockflow-categories">
                {(workspace?.categories || []).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Unit of Measure *
              </label>
              <select
                value={itemForm.unit_of_measure}
                onChange={(e) => setItemForm({ ...itemForm, unit_of_measure: e.target.value })}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              >
                <option value="PCS">PCS (Pieces)</option>
                <option value="KGS">KGS (Kilograms)</option>
                <option value="MTR">MTR (Meters)</option>
                <option value="SHT">SHT (Sheets)</option>
                <option value="BOX">BOX (Boxes)</option>
                <option value="LTR">LTR (Liters)</option>
                <option value="DRM">DRM (Drums)</option>
                <option value="SET">SET (Sets)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-md text-light-on-surface">
                  HSN / SAC Code
                </label>
                <input
                  type="text"
                  value={itemForm.hsn_code}
                  onChange={(e) => setItemForm({ ...itemForm, hsn_code: e.target.value })}
                  placeholder="7304"
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface focus:border-light-primary focus:ring-0"
                />
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-md text-light-on-surface">GST Slab %</label>
                <select
                  value={itemForm.gst_rate}
                  onChange={(e) => setItemForm({ ...itemForm, gst_rate: Number(e.target.value) })}
                  className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface focus:border-light-primary focus:ring-0"
                >
                  {GST_RATES.map((r) => (
                    <option key={r} value={r}>
                      {r}%
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Selling Price (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={itemForm.selling_price}
                onChange={(e) => setItemForm({ ...itemForm, selling_price: Number(e.target.value) })}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Cost Price (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={itemForm.cost_price}
                onChange={(e) => setItemForm({ ...itemForm, cost_price: Number(e.target.value) })}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                {editingItem ? 'Current Stock Qty (via Stock In/Out)' : 'Opening Stock Qty *'}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={Boolean(editingItem)}
                value={itemForm.current_stock_qty}
                onChange={(e) =>
                  setItemForm({ ...itemForm, current_stock_qty: Number(e.target.value) })
                }
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface disabled:opacity-60"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Reorder Threshold *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={itemForm.reorder_threshold}
                onChange={(e) =>
                  setItemForm({ ...itemForm, reorder_threshold: Number(e.target.value) })
                }
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-gutter-sm">
              <input
                id="item-active-toggle"
                type="checkbox"
                checked={itemForm.is_active}
                onChange={(e) => setItemForm({ ...itemForm, is_active: e.target.checked })}
                className="w-4 h-4 rounded-sm border-border-strong text-light-primary focus:ring-light-primary"
              />
              <label
                htmlFor="item-active-toggle"
                className="font-label text-label-md text-light-on-surface"
              >
                Item is Active (available in invoice dropdowns)
              </label>
            </div>
          </div>

          <footer className="pt-gutter-md border-t border-border-subtle flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setIsItemModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingItem ? 'Update Item' : 'Save Item'}
            </button>
          </footer>
        </form>
      </Modal>

      {/* Modal: View Item Details */}
      <Modal
        isOpen={Boolean(viewItem)}
        onClose={() => setViewItem(null)}
        title={viewItem?.name || 'Item Details'}
        eyebrow={viewItem?.sku}
        maxWidth="xl"
      >
        {viewItem && (
          <div className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm bg-light-surface-container-low border border-border-subtle rounded p-gutter-md">
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  Category
                </span>
                <span className="font-title text-title-sm text-light-on-surface">
                  {viewItem.category}
                </span>
              </div>
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  HSN / GST
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {viewItem.hsn_code || '—'} · {viewItem.gst_rate}%
                </span>
              </div>
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  Available Stock
                </span>
                <span className="font-mono text-mono-sm text-light-primary">
                  {viewItem.current_stock_qty} {viewItem.unit_of_measure}
                </span>
              </div>
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  Selling Price
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {formatCurrency(viewItem.selling_price)}
                </span>
              </div>
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  Cost Price
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {formatCurrency(viewItem.cost_price)}
                </span>
              </div>
              <div>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant block">
                  Reorder Threshold
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {viewItem.reorder_threshold} {viewItem.unit_of_measure}
                </span>
              </div>
            </div>

            {canEditInventory && (
              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => {
                    const it = viewItem;
                    setViewItem(null);
                    void openStockInModal(it);
                  }}
                  className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-md"
                >
                  Stock In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const it = viewItem;
                    setViewItem(null);
                    openEditItemModal(it);
                  }}
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
                >
                  Edit Item
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal: Stock In (GRN) */}
      <Modal
        isOpen={isStockInModalOpen}
        onClose={() => setIsStockInModalOpen(false)}
        title="Record Stock In (GRN Receipt)"
        subtitle="Increase stock quantity and log incoming purchase receipt in PostgreSQL."
      >
        <form onSubmit={handleStockInSubmit} className="flex flex-col gap-gutter-md">
          {movementError && (
            <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm">
              {movementError}
            </div>
          )}

          <div className="flex flex-col gap-gutter-xs">
            <label className="font-label text-label-md text-light-on-surface">Select Item *</label>
            <select
              required
              value={movementForm.itemId}
              onChange={(e) => {
                const it = modalItems.find((x) => x.id === e.target.value);
                setMovementForm({
                  ...movementForm,
                  itemId: e.target.value,
                  unitCost: it ? String(it.cost_price) : '',
                });
              }}
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
            >
              {modalItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.sku}) — Current: {i.current_stock_qty} {i.unit_of_measure}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Quantity Received *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={movementForm.quantity}
                onChange={(e) =>
                  setMovementForm({ ...movementForm, quantity: Number(e.target.value) })
                }
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Unit Cost (₹, optional)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={movementForm.unitCost}
                onChange={(e) => setMovementForm({ ...movementForm, unitCost: e.target.value })}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Supplier (Optional)
              </label>
              <select
                value={movementForm.partyId}
                onChange={(e) => setMovementForm({ ...movementForm, partyId: e.target.value })}
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
              >
                <option value="">None / Direct Purchase</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                GRN / Bill Reference #
              </label>
              <input
                type="text"
                value={movementForm.referenceNo}
                onChange={(e) => setMovementForm({ ...movementForm, referenceNo: e.target.value })}
                placeholder="e.g. GRN-2026-0884"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface focus:border-light-primary focus:ring-0"
              />
            </div>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label className="font-label text-label-md text-light-on-surface">
              Warehouse / Shed
            </label>
            <input
              type="text"
              value={movementForm.warehouseShed}
              onChange={(e) =>
                setMovementForm({ ...movementForm, warehouseShed: e.target.value })
              }
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label className="font-label text-label-md text-light-on-surface">Notes</label>
            <input
              type="text"
              value={movementForm.note}
              onChange={(e) => setMovementForm({ ...movementForm, note: e.target.value })}
              placeholder="Purchase batch notes..."
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            />
          </div>

          <footer className="pt-gutter-md border-t border-border-subtle flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setIsStockInModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-gutter-md py-gutter-sm rounded bg-light-secondary text-light-on-secondary font-label text-label-lg disabled:opacity-50"
            >
              {saving ? 'Recording...' : 'Confirm Stock In'}
            </button>
          </footer>
        </form>
      </Modal>

      {/* Modal: Stock Out (Manual Adjustment) */}
      <Modal
        isOpen={isStockOutModalOpen}
        onClose={() => setIsStockOutModalOpen(false)}
        title="Record Stock Out (Manual Adjustment)"
        subtitle="Deduct stock for shopfloor consumption, samples, or damaged goods."
      >
        <form onSubmit={handleStockOutSubmit} className="flex flex-col gap-gutter-md">
          {movementError && (
            <div className="p-gutter-sm rounded bg-danger-container text-on-danger-container font-body text-body-sm">
              {movementError}
            </div>
          )}

          <div className="flex flex-col gap-gutter-xs">
            <label className="font-label text-label-md text-light-on-surface">Select Item *</label>
            <select
              required
              value={movementForm.itemId}
              onChange={(e) => setMovementForm({ ...movementForm, itemId: e.target.value })}
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface focus:border-light-primary focus:ring-0"
            >
              {modalItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.sku}) — Available: {i.current_stock_qty} {i.unit_of_measure}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Quantity to Deduct *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={movementForm.quantity}
                onChange={(e) =>
                  setMovementForm({ ...movementForm, quantity: Number(e.target.value) })
                }
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-light-on-surface">
                Reference / Slip #
              </label>
              <input
                type="text"
                value={movementForm.referenceNo}
                onChange={(e) => setMovementForm({ ...movementForm, referenceNo: e.target.value })}
                placeholder="e.g. ISS-2026-041"
                className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-mono-sm font-mono text-light-on-surface"
              />
            </div>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label className="font-label text-label-md text-light-on-surface">
              Reason / Note *
            </label>
            <input
              type="text"
              required
              value={movementForm.note}
              onChange={(e) => setMovementForm({ ...movementForm, note: e.target.value })}
              placeholder="e.g. Shopfloor assembly release or damaged units"
              className="bg-light-surface-container-low border border-border-subtle rounded px-gutter-sm py-gutter-xs text-body-sm font-body text-light-on-surface"
            />
          </div>

          <footer className="pt-gutter-md border-t border-border-subtle flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setIsStockOutModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded border border-border-strong bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-50"
            >
              {saving ? 'Updating...' : 'Confirm Stock Out'}
            </button>
          </footer>
        </form>
      </Modal>

      {/* Confirm Delete */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Inventory Item"
        message={`Are you sure you want to delete "${deleteTarget?.name}" (${deleteTarget?.sku})? Items referenced by existing invoices cannot be deleted.`}
        confirmLabel="Delete Item"
        variant="danger"
      />
    </div>
  );
}

export default function ItemsPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div className="py-12 text-center">Loading inventory...</div>}>
        <ItemsContent />
      </Suspense>
    </AppLayout>
  );
}
