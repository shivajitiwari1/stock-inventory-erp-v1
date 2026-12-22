'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthContext';
import { FiEdit, FiX, FiLoader, FiSearch, FiBox } from 'react-icons/fi';

interface AttributeQuantityRule {
  key: string;
  value: string;
  quantity: number;
}

interface InventoryItem {
  id: string;
  productId: string;
  warehouseId: string;
  productName: string;
  sku: string;
  category: string;
  warehouseName: string;
  warehouseArchived: boolean;
  availableQuantity: number;
  reservedQuantity: number;
  totalQuantity: number;
  damagedQuantity: number;
  lostQuantity: number;
  minQuantity: number;
  supplierName: string;
  attributeQuantityRules: AttributeQuantityRule[];
}

const CACHE_KEY = 'erp-stock-management';

function readCache(): InventoryItem[] | null {
  try {
    const raw = null as string|null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeCache(list: InventoryItem[]) {
  try { void list; } catch {}
}

type SortKey = 'productName' | 'warehouseName' | 'supplierName' | 'availableQuantity' | 'reservedQuantity' | 'totalQuantity' | 'minQuantity' | 'status';
type SortDir = 'asc' | 'desc';

export default function StockManagementPage() {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const { canDo } = useAuth();
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [showArchivedWh, setShowArchivedWh] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('productName');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  useEffect(() => {
    fetchInventory();
  }, []);

  const enrich = (raw: any[], products: any[], warehouses: any[]): InventoryItem[] =>
    raw.map((item) => {
      const product = products.find((p: any) => p.id === item.productId) || {};
      const warehouse = warehouses.find((w: any) => w.id === item.warehouseId) || {};
      return {
        id: item.id,
        productId: item.productId,
        warehouseId: item.warehouseId,
        totalQuantity: item.totalQuantity || 0,
        availableQuantity: item.availableQuantity || 0,
        reservedQuantity: item.reservedQuantity || 0,
        damagedQuantity: item.damagedQuantity || 0,
        lostQuantity: item.lostQuantity || 0,
        productName: product.name || item.productId,
        sku: product.sku || '-',
        category: product.category || '-',
        warehouseName: warehouse.name || item.warehouseId,
        warehouseArchived: warehouse.status === 'ARCHIVED',
        minQuantity: product.minQuantity || 0,
        supplierName: product.supplierName || '',
        attributeQuantityRules: product.attributeQuantityRules || [],
      };
    });

  const fetchInventory = async () => {
    try {
      const [invRes, prodRes, whRes] = await Promise.all([
        fetch('/api/inventory'),
        fetch('/api/products'),
        fetch('/api/warehouses'),
      ]);
      const [invData, products, warehouses] = await Promise.all([
        invRes.json(), prodRes.json(), whRes.json(),
      ]);
      const enrichedList = enrich(invData || [], products || [], warehouses || []);
      writeCache(enrichedList);
      setInventory(enrichedList);
    } catch (error) {
      console.error('Failed to fetch inventory:', error);
    } finally {
      setLoading(false);
    }
  };

  const totalStock = inventory.reduce((s, i) => s + i.totalQuantity, 0);
  const availableStock = inventory.reduce((s, i) => s + i.availableQuantity, 0);
  const reservedStock = inventory.reduce((s, i) => s + i.reservedQuantity, 0);
  const lowStockCount = inventory.filter(i => i.availableQuantity > 0 && i.availableQuantity <= i.minQuantity).length;
  const outOfStockCount = inventory.filter(i => i.availableQuantity === 0).length;

  const handleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const getStatus = (item: InventoryItem) =>
    item.availableQuantity === 0 ? 'out'
      : item.availableQuantity <= item.minQuantity ? 'low' : 'healthy';

  const statusOrder: Record<string, number> = { out: 0, low: 1, healthy: 2 };

  const displayInventory = (() => {
    const base = showArchivedWh ? inventory : inventory.filter(i => !i.warehouseArchived);
    const term = searchTerm.trim().toLowerCase();
    const filtered = term
      ? base.filter(i =>
          i.productName.toLowerCase().includes(term) ||
          i.warehouseName.toLowerCase().includes(term)
        )
      : base;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'status') {
        cmp = statusOrder[getStatus(a)] - statusOrder[getStatus(b)];
      } else if (
        sortKey === 'availableQuantity' ||
        sortKey === 'reservedQuantity' ||
        sortKey === 'totalQuantity' ||
        sortKey === 'minQuantity'
      ) {
        cmp = a[sortKey] - b[sortKey];
      } else {
        cmp = (a[sortKey] as string).localeCompare(b[sortKey] as string);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  })();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-2 border-blue-500/25 border-t-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiBox className="h-3.5 w-3.5" /> Stock Control</p>
          <h1 className="erp-page-title">Stock Management</h1>
          <p className="erp-page-sub">Manage stock levels and monitor inventory status across warehouses.</p>
        </div>
        <label
          onClick={() => setShowArchivedWh(v => !v)}
          className="flex cursor-pointer select-none items-center gap-2 whitespace-nowrap text-sm font-medium text-gray-600 dark:text-slate-300 shrink-0"
        >
          <span className={`relative h-5 w-10 rounded-full transition-colors ${showArchivedWh ? 'bg-blue-600' : 'bg-gray-300 dark:bg-white/15'}`}>
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${showArchivedWh ? 'translate-x-5' : 'translate-x-0'}`} />
          </span>
          Show Archived
        </label>
      </div>

      {/* Search */}
      <div className="erp-toolbar">
        <div className="erp-search">
          <FiSearch />
          <input
            type="text"
            placeholder="Search by product or warehouse..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
        {searchTerm && (
          <button onClick={() => setSearchTerm('')} className="erp-chip" style={{ cursor: 'pointer' }}>
            <FiX className="h-3.5 w-3.5" /> Clear search
          </button>
        )}
        <span className="erp-chip"><strong>{displayInventory.length}</strong> of {inventory.length} rows</span>
      </div>

      {/* Inventory table */}
      <div className="erp-panel">
        <div className="erp-panel-head">
          <div>
            <h2 className="erp-panel-title">Inventory Details</h2>
            <p className="erp-panel-sub">Adjust available and reserved quantities per warehouse</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="erp-pill erp-pill-good"><span className="h-1.5 w-1.5 rounded-full bg-current" /> Healthy</span>
            <span className="erp-pill erp-pill-warn"><span className="h-1.5 w-1.5 rounded-full bg-current" /> Low Stock</span>
            <span className="erp-pill erp-pill-bad"><span className="h-1.5 w-1.5 rounded-full bg-current" /> Out of Stock</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr>
                {(
                  [
                    { key: 'productName', label: 'Product', align: 'left', cls: '' },
                    { key: 'warehouseName', label: 'Warehouse', align: 'left', cls: 'hidden sm:table-cell' },
                    { key: 'supplierName', label: 'Supplier', align: 'left', cls: 'hidden lg:table-cell' },
                    { key: 'availableQuantity', label: 'Available', align: 'right', cls: '' },
                    { key: 'reservedQuantity', label: 'Reserved', align: 'right', cls: 'hidden md:table-cell' },
                    { key: 'totalQuantity', label: 'Total', align: 'right', cls: '' },
                    { key: 'minQuantity', label: 'Min Qty', align: 'right', cls: 'hidden md:table-cell' },
                    { key: 'status', label: 'Status', align: 'center', cls: '' },
                    { key: null, label: 'Action', align: 'center', cls: '' },
                  ] as { key: SortKey | null; label: string; align: string; cls: string }[]
                ).map(({ key, label, align, cls }) => (
                  <th
                    key={label}
                    onClick={key ? () => handleSort(key) : undefined}
                    className={`px-5 py-3.5 text-${align} ${cls} ${key ? 'cursor-pointer select-none' : ''}`}
                  >
                    {label}
                    {key && sortKey === key && (
                      <span className="ml-1">{sortDir === 'asc' ? '▲' : '▼'}</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayInventory.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-4">
                    <div className="erp-empty">
                      <div className="erp-empty-icon"><FiBox className="h-5 w-5" /></div>
                      <p className="erp-empty-title">No inventory records found</p>
                      <p className="erp-empty-text">{searchTerm ? 'Try a different product or warehouse name.' : 'Stock rows will appear once products are added to a warehouse.'}</p>
                    </div>
                  </td>
                </tr>
              ) : displayInventory.map((item, idx) => {
                const status = getStatus(item);
                return (
                  <tr key={item.id} className={item.warehouseArchived ? 'opacity-60' : ''}>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-blue-500/15 bg-blue-500/10 text-xs font-bold"
                          style={{ color: ['#2563eb', '#7c3aed', '#0891b2', '#059669'][idx % 4] }}
                        >
                          {item.productName.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-gray-900 dark:text-slate-100">{item.productName}</div>
                          <div className="font-mono text-[11px] text-gray-400 dark:text-slate-500">{item.sku}</div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-5 py-4 text-sm text-gray-600 dark:text-slate-300 sm:table-cell">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{item.warehouseName}</span>
                        {item.warehouseArchived && <span className="erp-pill erp-pill-warn">ARCHIVED</span>}
                      </div>
                    </td>
                    <td className="hidden px-5 py-4 text-sm text-gray-500 dark:text-slate-400 lg:table-cell">{item.supplierName || '—'}</td>
                    <td className="px-5 py-4 text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100">{item.availableQuantity}</td>
                    <td className="hidden px-5 py-4 text-center text-sm tabular-nums text-gray-500 dark:text-slate-400 md:table-cell">{item.reservedQuantity}</td>
                    <td className="px-5 py-4 text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100">{item.totalQuantity}</td>
                    <td className="hidden px-5 py-4 text-center text-sm tabular-nums text-gray-500 dark:text-slate-400 md:table-cell">{item.minQuantity}</td>
                    <td className="px-5 py-4 text-center">
                      <span className={`erp-pill ${status === 'out' ? 'erp-pill-bad' : status === 'low' ? 'erp-pill-warn' : 'erp-pill-good'}`}>
                        {status === 'out' ? 'Out of Stock' : status === 'low' ? 'Low Stock' : 'Healthy'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-center">
                      {canDo('stock-management', 'edit') && (
                        <button
                          onClick={() => setEditingItem(item)}
                          className="erp-icon-btn info"
                          title="Adjust stock"
                        >
                          <FiEdit className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editingItem && (
        <StockAdjustmentModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSave={(updated) => {
            setInventory(prev => {
              const newList = prev.map(i => i.id === updated.id ? updated : i);
              writeCache(newList);
              return newList;
            });
            setEditingItem(null);
          }}
        />
      )}
    </div>
  );
}

function StockAdjustmentModal({ item, onClose, onSave }: {
  item: InventoryItem;
  onClose: () => void;
  onSave: (updated: InventoryItem) => void;
}) {
  const [availableQuantity, setAvailable] = useState(item.availableQuantity);
  const [reservedQuantity, setReserved] = useState(item.reservedQuantity);
  const [saving, setSaving] = useState(false);
  const [variantQtys, setVariantQtys] = useState<AttributeQuantityRule[]>(
    item.attributeQuantityRules.map(r => ({ ...r }))
  );

  const hasVariants = variantQtys.length > 0;
  const variantTotal = variantQtys.reduce((s, v) => s + v.quantity, 0);
  const totalQuantity = availableQuantity + reservedQuantity;
  const variantMismatch = hasVariants && variantTotal !== availableQuantity;

  // Auto-distribute remaining qty proportionally across variants
  const autoBalance = () => {
    if (!hasVariants || availableQuantity === 0) return;
    const total = variantQtys.reduce((s, v) => s + v.quantity, 0) || variantQtys.length;
    let remaining = availableQuantity;
    const balanced = variantQtys.map((v, i) => {
      if (i === variantQtys.length - 1) return { ...v, quantity: remaining };
      const share = Math.round((v.quantity / total) * availableQuantity);
      remaining -= share;
      return { ...v, quantity: share };
    });
    setVariantQtys(balanced);
  };

  const updateVariant = (i: number, qty: number) => {
    const updated = [...variantQtys];
    updated[i] = { ...updated[i], quantity: Math.max(0, qty) };
    setVariantQtys(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const invRes = await fetch(`/api/inventory/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: item.productId,
          warehouseId: item.warehouseId,
          availableQuantity,
          reservedQuantity,
          totalQuantity,
          damagedQuantity: item.damagedQuantity,
          lostQuantity: item.lostQuantity,
        }),
      });

      if (!invRes.ok) return;
      const saved = await invRes.json();

      if (hasVariants) {
        await fetch(`/api/products/${item.productId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ attributeQuantityRules: variantQtys }),
        });
      }

      // Build the fully updated enriched item — keep all non-inventory fields from the original
      onSave({
        ...item,
        availableQuantity: saved.availableQuantity,
        reservedQuantity: saved.reservedQuantity,
        totalQuantity: saved.totalQuantity,
        damagedQuantity: saved.damagedQuantity,
        lostQuantity: saved.lostQuantity,
        attributeQuantityRules: variantQtys,
      });
    } catch (error) {
      console.error('Failed to update inventory:', error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-[#111c2e] rounded-2xl shadow-2xl w-full max-w-lg p-6 sm:p-8 max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-white/10">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">Adjust Stock</h2>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-gray-500 mb-6">{item.productName} — {item.warehouseName}</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Available Qty</label>
              <input type="number" value={availableQuantity} min="0"
                onChange={e => setAvailable(Math.max(0, parseInt(e.target.value) || 0))}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Reserved Qty</label>
              <input type="number" value={reservedQuantity} min="0"
                onChange={e => setReserved(Math.max(0, parseInt(e.target.value) || 0))}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>

          <div className="bg-gray-50 px-4 py-2.5 rounded-lg flex justify-between text-sm font-medium">
            <span className="text-gray-500">Total Quantity</span>
            <span className="text-gray-900">{totalQuantity}</span>
          </div>

          {hasVariants && (
            <div className="border border-purple-200 rounded-xl p-4 bg-purple-50 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-purple-800">Variant Distribution</p>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                    variantMismatch ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                  }`}>
                    {variantMismatch
                      ? `${variantTotal} ≠ ${availableQuantity} available`
                      : `✓ Balanced (${variantTotal})`}
                  </span>
                  {variantMismatch && (
                    <button type="button" onClick={autoBalance}
                      className="text-xs text-purple-700 underline hover:text-purple-900">
                      Auto-balance
                    </button>
                  )}
                </div>
              </div>

              {variantQtys.map((rule, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-sm text-purple-700 font-medium w-36 shrink-0">
                    {rule.key}: {rule.value}
                  </span>
                  <input type="number" value={rule.quantity} min="0"
                    onChange={e => updateVariant(i, parseInt(e.target.value) || 0)}
                    className="flex-1 px-3 py-1.5 border rounded-lg focus:ring-2 focus:ring-purple-400 bg-white text-sm" />
                  <span className="text-xs text-gray-400 w-10 text-right shrink-0">
                    {availableQuantity > 0 ? `${Math.round((rule.quantity / availableQuantity) * 100)}%` : '0%'}
                  </span>
                </div>
              ))}
              <p className="text-xs text-purple-500">
                Variant quantities must sum to Available ({availableQuantity}). Use Auto-balance to distribute proportionally.
              </p>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button type="submit" disabled={saving || (hasVariants && variantMismatch)}
              className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 font-medium disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2">
              {saving ? <><FiLoader className="w-4 h-4 animate-spin" />Saving...</> : 'Update Stock'}
            </button>
            <button type="button" onClick={onClose}
              className="flex-1 bg-gray-200 text-gray-700 py-2.5 rounded-lg hover:bg-gray-300 font-medium">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
