'use client';

import { useEffect, useState } from 'react';
import PageLoader, { PageLoadError } from '@/components/PageLoader';
import { useAuth } from '@/components/AuthContext';
import { FiEdit, FiX, FiSearch, FiBox } from 'react-icons/fi';
import Link from 'next/link';

interface InventoryItem {
  id: string;
  productId: string;
  warehouseId: string;
  productName: string;
  sku: string;
  category: string;
  warehouseName: string;
  projectName: string;
  warehouseArchived: boolean;
  availableQuantity: number;
  reservedQuantity: number;
  totalQuantity: number;
  damagedQuantity: number;
  lostQuantity: number;
  minQuantity: number;
  supplierName: string;
}

type RawInventory = { id: string; productId: string; warehouseId: string; totalQuantity?: number | string; availableQuantity?: number | string; reservedQuantity?: number | string; damagedQuantity?: number | string; lostQuantity?: number | string };
type Product = { id: string; name?: string; sku?: string; category?: string; minQuantity?: number | string; supplierName?: string };
type Warehouse = { id: string; name?: string; status?: string; projectName?: string; shared?: number | string | boolean };
function enrich(raw: RawInventory[], products: Product[], warehouses: Warehouse[]): InventoryItem[] {
  const byProduct = new Map(products.map(p => [p.id, p]));
  const byWarehouse = new Map(warehouses.map(w => [w.id, w]));
  return raw.map(item => {
    const product = byProduct.get(item.productId);
    const warehouse = byWarehouse.get(item.warehouseId);
    return {
      id: item.id, productId: item.productId, warehouseId: item.warehouseId,
      totalQuantity: Number(item.totalQuantity ?? 0),
      availableQuantity: Number(item.availableQuantity ?? 0),
      reservedQuantity: Number(item.reservedQuantity ?? 0),
      damagedQuantity: Number(item.damagedQuantity ?? 0),
      lostQuantity: Number(item.lostQuantity ?? 0),
      productName: product?.name || item.productId, sku: product?.sku || '-',
      category: product?.category || '-', warehouseName: warehouse?.name || item.warehouseId,
      projectName: warehouse?.projectName || (Number(warehouse?.shared) === 1 ? 'Shared warehouse' : 'Unassigned'),
      warehouseArchived: warehouse?.status === 'ARCHIVED',
      minQuantity: Number(product?.minQuantity ?? 0), supplierName: product?.supplierName || '',
    };
  });
}

type SortKey = 'productName' | 'warehouseName' | 'projectName' | 'supplierName' | 'availableQuantity' | 'reservedQuantity' | 'totalQuantity' | 'minQuantity' | 'status';
type SortDir = 'asc' | 'desc';

export default function StockManagementPage() {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const { canDo, user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [showArchivedWh, setShowArchivedWh] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('productName');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  useEffect(() => {
    const controller = new AbortController();
    async function fetchInventory() {
      try {
        const responses = await Promise.all(['/api/inventory','/api/products','/api/warehouses?includeArchived=1'].map(path => fetch(path,{signal:controller.signal})));
        if (responses.some(r => !r.ok)) throw new Error('Failed to load inventory');
        const [raw,products,warehouses] = await Promise.all(responses.map(r => r.json()));
        if (![raw,products,warehouses].every(Array.isArray)) throw new Error('Invalid inventory response');
        if (!controller.signal.aborted) setInventory(enrich(raw,products,warehouses));
      } catch { if (!controller.signal.aborted) setLoadError(true); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void fetchInventory();
    return () => controller.abort();
  }, []);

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
          i.warehouseName.toLowerCase().includes(term) || i.projectName.toLowerCase().includes(term)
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

  if (loading) return <PageLoader />;
  if (loadError) return <PageLoadError />;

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
            placeholder="Search by product, warehouse or project..."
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
            <p className="erp-panel-sub">View stock balances. Use Stock Adjustment to make audited corrections.</p>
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
                    { key: 'projectName', label: 'Project Name', align: 'left', cls: '' },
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
                  <td colSpan={10} className="px-6 py-4">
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
                    <td className="px-5 py-4 text-sm text-gray-600 dark:text-slate-300">{item.projectName}</td>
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
                      {!item.warehouseArchived && user?.modules?.includes('adjustments') && canDo('stock-management', 'edit') && canDo('stock-management', 'post') && (
                        <Link href="/stock-adjustment" className="erp-icon-btn info" title="Open Stock Adjustment" aria-label="Open Stock Adjustment">
                          <FiEdit className="h-4 w-4" />
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
