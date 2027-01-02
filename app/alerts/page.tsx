'use client';

import { useEffect, useState, useRef } from 'react';
import { FiEdit2, FiCheck, FiX, FiSearch } from 'react-icons/fi';

interface AlertItem {
  id: string;
  productId: string;
  warehouseId: string;
  productName: string;
  warehouseName: string;
  availableQuantity: number;
  minQuantity: number;
  status: 'In Stock' | 'Low Stock' | 'Out of Stock';
}

function MinQtyEdit({ item, onUpdated }: { item: AlertItem; onUpdated: (productId: string, newMin: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(item.minQuantity.toString());
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const save = async () => {
    const newMin = parseInt(value) || 0;
    setSaving(true);
    try {
      const res = await fetch(`/api/products/${item.productId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minQuantity: newMin }),
      });
      if (res.ok) {
        onUpdated(item.productId, newMin);
        setEditing(false);
      }
    } catch {}
    setSaving(false);
  };

  if (!editing) {
    return (
      <div className="flex items-center justify-end gap-1">
        <span>{item.minQuantity}</span>
        <button aria-label="Edit" onClick={() => { setEditing(true); setTimeout(() => inputRef.current?.focus(), 50); }}
          className="text-gray-400 hover:text-blue-600 ml-1">
          <FiEdit2 className="w-3 h-3" />
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-end gap-1">
      <input ref={inputRef} type="number" min="0" value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }}
        className="w-16 px-1 py-0.5 border border-blue-400 rounded text-right text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
      />
      <button onClick={save} disabled={saving} className="text-green-600 hover:text-green-800 disabled:opacity-40">
        <FiCheck className="w-3.5 h-3.5" />
      </button>
      <button aria-label="Close" onClick={() => { setEditing(false); setValue(item.minQuantity.toString()); }} className="text-gray-400 hover:text-red-600">
        <FiX className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export default function AlertsPage() {
  const [lowStock, setLowStock] = useState<AlertItem[]>([]);
  const [outOfStock, setOutOfStock] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleMinQtyUpdate = (productId: string, newMin: number) => {
    const update = (list: AlertItem[]) => list.map(i => i.productId === productId ? { ...i, minQuantity: newMin } : i);
    setLowStock(prev => update(prev));
    setOutOfStock(prev => update(prev));
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [invRes, prodRes, whRes] = await Promise.all([
          fetch('/api/inventory'),
          fetch('/api/products'),
          fetch('/api/warehouses'),
        ]);
        const [inventory, products, warehouses] = await Promise.all([
          invRes.json(),
          prodRes.json(),
          whRes.json(),
        ]);

        const enriched = (inventory || []).map((item: any) => {
          const product = (products || []).find((p: any) => p.id === item.productId) || {};
          const warehouse = (warehouses || []).find((w: any) => w.id === item.warehouseId) || {};
          const availableQuantity = Number(item.availableQuantity) || 0;
          const minQuantity = Number(product.minQuantity) || 0;
          return {
            ...item,
            productName: product.name || item.productId,
            warehouseName: warehouse.name || item.warehouseId,
            availableQuantity,
            minQuantity,
            status: availableQuantity === 0 ? 'Out of Stock' : availableQuantity <= minQuantity ? 'Low Stock' : 'In Stock',
          };
        });

        setLowStock(enriched.filter((item: any) =>
          item.minQuantity > 0 && item.availableQuantity > 0 && item.availableQuantity <= item.minQuantity
        ));
        setOutOfStock(enriched.filter((item: any) => item.availableQuantity === 0));
      } catch (error) {
        console.error('Failed to fetch alerts data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const applyFilter = (list: AlertItem[]) =>
    list
      .filter(i => ['productName', 'warehouseName'].some(f => String((i as any)[f] ?? '').toLowerCase().includes(searchTerm.toLowerCase())))
      .sort((a, b) => {
        if (!sortKey) return 0;
        const av = (a as any)[sortKey], bv = (b as any)[sortKey];
        const an = Number(av), bn = Number(bv);
        const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
        const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
        return sortDir === 'asc' ? cmp : -cmp;
      });

  const filteredLowStock = applyFilter(lowStock);
  const filteredOutOfStock = applyFilter(outOfStock);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="erp-page-title">Alerts</h1>
        <p className="mt-2 text-gray-600">Track low stock and out of stock conditions across your warehouses.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow-md p-6">
        <div className="relative">
          <FiSearch className="absolute left-3 top-3 text-gray-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Search by product or warehouse..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <p className="text-sm text-gray-500">Low Stock</p>
          <p className="mt-3 text-3xl font-semibold text-yellow-600">{lowStock.length}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <p className="text-sm text-gray-500">Out of Stock</p>
          <p className="mt-3 text-3xl font-semibold text-red-600">{outOfStock.length}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <p className="text-sm text-gray-500">Total Alert Items</p>
          <p className="mt-3 text-3xl font-semibold text-gray-900">{lowStock.length + outOfStock.length}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl bg-white shadow-sm border border-gray-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-200">
            <h2 className="text-xl font-semibold text-gray-900">Low Stock Alerts</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th onClick={() => handleSort('productName')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Product {sortKey === 'productName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                  <th onClick={() => handleSort('warehouseName')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Warehouse {sortKey === 'warehouseName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                  <th onClick={() => handleSort('availableQuantity')} className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Available {sortKey === 'availableQuantity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                  <th onClick={() => handleSort('minQuantity')} className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Min Qty {sortKey === 'minQuantity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredLowStock.length === 0 ? (
                  <tr><td colSpan={4} className="px-6 py-6 text-center text-gray-400">No low stock alerts.</td></tr>
                ) : filteredLowStock.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 text-sm text-gray-900">{item.productName}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 hidden sm:table-cell">{item.warehouseName}</td>
                    <td className="px-6 py-4 text-sm text-center text-yellow-600 font-semibold">{item.availableQuantity}</td>
                    <td className="px-6 py-4 text-sm text-center text-gray-900">
                      <MinQtyEdit item={item} onUpdated={handleMinQtyUpdate} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl bg-white shadow-sm border border-gray-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-200">
            <h2 className="text-xl font-semibold text-gray-900">Out of Stock Alerts</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th onClick={() => handleSort('productName')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Product {sortKey === 'productName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                  <th onClick={() => handleSort('warehouseName')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Warehouse {sortKey === 'warehouseName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                  <th onClick={() => handleSort('status')} className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Status {sortKey === 'status' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredOutOfStock.length === 0 ? (
                  <tr><td colSpan={3} className="px-6 py-6 text-center text-gray-400">No out of stock items.</td></tr>
                ) : filteredOutOfStock.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 text-sm text-gray-900">{item.productName}</td>
                    <td className="px-6 py-4 text-sm text-gray-500 hidden sm:table-cell">{item.warehouseName}</td>
                    <td className="px-6 py-4 text-sm text-center text-red-600 font-semibold">Out of Stock</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
