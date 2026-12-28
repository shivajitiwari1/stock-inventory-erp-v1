'use client';
import PageLoader from '@/components/PageLoader';

import { useEffect, useState } from 'react';
import { warehouseFormValues } from '@/lib/warehouseForm';
import { useAuth } from '@/components/AuthContext';
import { FiPlus, FiEdit, FiTrash2, FiSearch, FiX, FiRefreshCw, FiLoader, FiPackage } from 'react-icons/fi';

const CACHE_KEY = 'erp-warehouses';

function readCache<T>(): T[] | null {
  try {
    const raw = null as string|null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeCache<T>(list: T[]) {
  try { void list; } catch {}
}

interface Warehouse {
  id: string;
  name: string;
  code?: string;
  location: string;
  manager: string;
  capacity: number;
  currentUsage: number;
  computedUsage?: number;
  remainingCapacity?: number | null;
  utilizationPercent?: number | null;
  capacityConfigured?: boolean;
  capacityNote?: string | null;
  capacityWarning?: boolean;
  capacityFull?: boolean;
  capacityUnit?: string;
  capacityMode?: string;
  warningThreshold?: number;
  enforcement?: string;
  binTracking?: number;
  projectId?: string | null;
  projectName?: string | null;
  warehouseType?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  address?: string;
  phone?: string;
  archivedAt?: string;
}

export default function WarehousesPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<Warehouse | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewingWarehouse, setViewingWarehouse] = useState<Warehouse | null>(null);
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [projects, setProjects] = useState<{ id: string; name: string; code?: string }[]>([]);
  const [filterProject, setFilterProject] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const { canDo } = useAuth();

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  useEffect(() => {
    const cached = readCache<Warehouse>();
    if (cached) {
      setWarehouses(cached);
      setLoading(false);
    }
    fetchWarehouses();
    fetch('/api/projects/context')
      .then(r => r.json())
      .then(d => setProjects(Array.isArray(d?.projects) ? d.projects : []))
      .catch(() => setProjects([]));
  }, []);

  const fetchWarehouses = async () => {
    try {
      const response = await fetch('/api/warehouses?includeArchived=1');
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError((data && (data as any).error) || `Failed to load warehouses (${response.status})`);
        setWarehouses([]);
        return;
      }
      const list = Array.isArray(data) ? data : Array.isArray(data?.warehouses) ? data.warehouses : [];
      setWarehouses(list);
      writeCache(list);
    } catch (error) {
      console.error('Failed to fetch warehouses:', error);
      setError('Failed to load warehouses');
      setWarehouses([]);
    } finally {
      setLoading(false);
    }
  };

  const handleArchive = async (id: string) => {
    setArchiving(true);
    try {
      const res = await fetch(`/api/warehouses/${id}`, { method: 'DELETE' });
      if (res.ok) {
        const updated = await res.json();
        setWarehouses(prev => {
          const newList = prev.map(w => w.id === id ? updated : w);
          writeCache(newList);
          return newList;
        });
      }
    } catch (error) {
      console.error('Failed to archive warehouse:', error);
    } finally {
      setArchiving(false);
      setArchiveTarget(null);
    }
  };

  const handleRestore = async (id: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/warehouses/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ACTIVE' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(typeof data?.error === 'string' ? data.error : `Failed to restore warehouse (${res.status})`);
        return;
      }
      const updated = await res.json();
      setWarehouses(prev => {
        const newList = prev.map(w => w.id === id ? updated : w);
        writeCache(newList);
        return newList;
      });
    } catch (error) {
      console.error('Failed to restore warehouse:', error);
      setError('Failed to restore warehouse');
    }
  };

  const filteredWarehouses = warehouses
    .filter(w => showArchived ? true : w.status !== 'ARCHIVED')
    .filter(w => !filterProject || String(w.projectId ?? '') === filterProject)
    .filter(w => !filterType || String(w.warehouseType ?? 'MAIN') === filterType)
    .filter(w => !filterStatus || String(w.status ?? 'ACTIVE') === filterStatus)
    .filter(w =>
      w.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(w.code ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(w.projectName ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(w.location ?? '').toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((a, b) => {
      // Always keep ARCHIVED rows at the bottom
      if (a.status === 'ARCHIVED' && b.status !== 'ARCHIVED') return 1;
      if (a.status !== 'ARCHIVED' && b.status === 'ARCHIVED') return -1;
      if (!sortKey) return 0;
      const av = (a as any)[sortKey], bv = (b as any)[sortKey];
      const an = Number(av), bn = Number(bv);
      const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
      const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:erp-page-title">Warehouses</h1>
          <p className="mt-2 text-gray-600">Manage warehouse locations, capacity, and stock storage.</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={showArchived}
            onClick={() => setShowArchived(v => !v)}
            className="flex items-center gap-2 cursor-pointer select-none rounded-md text-sm text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <span aria-hidden="true" className={`relative w-10 h-5 rounded-full transition-colors ${showArchived ? 'bg-blue-600' : 'bg-gray-300'}`}>
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${showArchived ? 'translate-x-5' : 'translate-x-0'}`} />
            </span>
            Show Archived
          </button>
          <button
            onClick={() => { setEditingWarehouse(null); setShowModal(true); }}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center space-x-2"
          >
            <FiPlus className="w-4 h-4" />
            <span>Add Warehouse</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-4 py-3 text-sm">
          <span>{error}</span>
          <button aria-label="Dismiss error" onClick={() => setError(null)} className="shrink-0 text-red-500 hover:text-red-700">
            <FiX className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & filters */}
      <div className="bg-white rounded-lg shadow-md p-6 space-y-3">
        <div className="relative">
          <FiSearch className="absolute left-3 top-3 text-gray-400 w-4 h-4" />
          <input
            type="text"
            aria-label="Search warehouses"
            placeholder="Search warehouses by name, code, project or location..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select aria-label="Filter by project" value={filterProject} onChange={(e) => setFilterProject(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500">
            <option value="">All Projects</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select aria-label="Filter by warehouse type" value={filterType} onChange={(e) => setFilterType(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500">
            <option value="">All Types</option>
            {['MAIN', 'STORE', 'SITE', 'TRANSIT', 'SCRAP', 'QUARANTINE'].map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <select aria-label="Filter by status" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500">
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
      </div>

      {/* Warehouses Table */}
      <div className="rounded-xl bg-white shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th onClick={() => handleSort('name')} className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Warehouse {sortKey === 'name' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('projectName')} className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Project {sortKey === 'projectName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden lg:table-cell">Type</th>
                <th onClick={() => handleSort('location')} className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden xl:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Location {sortKey === 'location' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden xl:table-cell">Manager</th>
                <th onClick={() => handleSort('capacity')} className="px-3 sm:px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Capacity {sortKey === 'capacity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('computedUsage')} className="px-3 sm:px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Usage {sortKey === 'computedUsage' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-3 sm:px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Remaining</th>
                <th onClick={() => handleSort('status')} className="px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Status {sortKey === 'status' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th scope="col" className="sticky right-0 z-10 bg-gray-50 dark:bg-slate-800 px-3 sm:px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredWarehouses.length === 0 && (
                <tr><td colSpan={10} className="px-3 sm:px-4 py-10 text-center text-gray-400">No warehouses found.</td></tr>
              )}
              {filteredWarehouses.map((warehouse: any) => {
                const isArchived = warehouse.status === 'ARCHIVED';
                const usagePercent = typeof warehouse.utilizationPercent === 'number' ? warehouse.utilizationPercent : null;
                const barColor = usagePercent === null ? 'bg-gray-400' : usagePercent >= 100 ? 'bg-red-600' : usagePercent >= (warehouse.warningThreshold ?? 80) ? 'bg-red-500' : usagePercent > 60 ? 'bg-yellow-500' : 'bg-green-500';
                return (
                  <tr key={warehouse.id} className={`hover:bg-gray-50 ${isArchived ? 'opacity-50' : ''}`}>
                    <td className="px-3 sm:px-4 py-4 text-sm font-medium text-gray-900">
                      <button
                        onClick={() => setViewingWarehouse(warehouse)}
                        className="text-blue-700 hover:underline font-medium text-left"
                      >
                        {warehouse.name}
                      </button>
                      <div className="text-xs text-gray-400">{warehouse.code || '—'}{warehouse.binTracking ? ' · Bin tracking' : ''}</div>
                    </td>
                    <td className="px-3 sm:px-4 py-4 text-sm text-gray-500">{warehouse.projectName || <span className="text-orange-500">No project</span>}</td>
                    <td className="px-3 sm:px-4 py-4 text-sm text-gray-500 hidden lg:table-cell">
                      <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">{warehouse.warehouseType || 'MAIN'}</span>
                    </td>
                    <td className="px-3 sm:px-4 py-4 text-sm text-gray-500 hidden xl:table-cell">{warehouse.location}</td>
                    <td className="px-3 sm:px-4 py-4 text-sm text-gray-500 hidden xl:table-cell">{warehouse.manager || '—'}</td>
                    <td className="px-3 sm:px-4 py-4 text-sm text-center text-gray-900 hidden md:table-cell">
                      {Number(warehouse.capacity) > 0 ? <>{warehouse.capacity} <span className="text-xs text-gray-400">{warehouse.capacityUnit || 'UNITS'}</span></> : <span className="text-gray-400">Not configured</span>}
                    </td>
                    <td className="px-3 sm:px-4 py-4 text-sm text-center">
                      {usagePercent === null ? (
                        <span className="text-xs text-gray-400" title={warehouse.capacityNote || undefined}>Not Configured</span>
                      ) : (
                        <div className="flex items-center space-x-2">
                          <div className="w-20 bg-gray-200 rounded-full h-2">
                            <div className={`h-2 rounded-full ${barColor}`} style={{ width: `${Math.min(usagePercent, 100)}%` }} />
                          </div>
                          <span className={warehouse.capacityFull ? 'text-red-600 font-semibold' : 'text-gray-900'}>
                            {warehouse.computedUsage} <span className="text-xs text-gray-400">({usagePercent}%)</span>
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 sm:px-4 py-4 text-sm text-center text-gray-900 hidden md:table-cell">
                      {warehouse.remainingCapacity === null || warehouse.remainingCapacity === undefined ? <span className="text-gray-400">Unknown</span> : warehouse.remainingCapacity}
                    </td>
                    <td className="px-3 sm:px-4 py-4 text-sm">
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${
                        warehouse.status === 'ACTIVE' ? 'bg-green-100 text-green-700' :
                        warehouse.status === 'ARCHIVED' ? 'bg-orange-100 text-orange-700' :
                        'bg-gray-100 text-gray-700'
                      }`}>
                        {warehouse.status}
                      </span>
                    </td>
                    <td className="sticky right-0 z-10 bg-white dark:bg-slate-900 px-3 sm:px-4 py-4 text-sm whitespace-nowrap space-x-2">
                      {isArchived ? (
                        canDo('warehouses', 'archive') && (
                          <button
                            onClick={() => handleRestore(warehouse.id)}
                            aria-label="Restore warehouse"
                            title="Restore warehouse"
                            className="text-green-600 hover:text-green-800 inline-block"
                          >
                            <FiRefreshCw aria-hidden="true" className="w-4 h-4" />
                          </button>
                        )
                      ) : (
                        <>
                          <button
                            onClick={() => { setEditingWarehouse(warehouse); setShowModal(true); }}
                            aria-label="Edit warehouse"
                            title="Edit warehouse"
                            className="text-blue-600 hover:text-blue-800 inline-block"
                          >
                            <FiEdit aria-hidden="true" className="w-4 h-4" />
                          </button>
                          {canDo('warehouses', 'archive') && (
                            <button
                              onClick={() => setArchiveTarget(warehouse.id)}
                              className="text-red-600 hover:text-red-800 inline-block"
                              aria-label="Archive warehouse"
                              title="Archive warehouse"
                            >
                              <FiTrash2 aria-hidden="true" className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <WarehouseModal
          warehouse={editingWarehouse}
          projects={projects}
          onClose={() => { setShowModal(false); setEditingWarehouse(null); }}
          onSave={(warehouse: Warehouse) => {
            setWarehouses(prev => {
              const updated = editingWarehouse
                ? prev.map(w => w.id === warehouse.id ? warehouse : w)
                : [...prev, warehouse];
              writeCache(updated);
              return updated;
            });
            setShowModal(false);
            setEditingWarehouse(null);
          }}
        />
      )}
      {archiveTarget && (
        <ArchiveConfirmModal
          onConfirm={() => handleArchive(archiveTarget)}
          onCancel={() => setArchiveTarget(null)}
          isLoading={archiving}
        />
      )}

      {viewingWarehouse && (
        <WarehouseInventoryModal
          warehouse={viewingWarehouse}
          onClose={() => setViewingWarehouse(null)}
        />
      )}
    </div>
  );
}

function WarehouseInventoryModal({ warehouse, onClose }: { warehouse: Warehouse; onClose: () => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch(`/api/inventory?warehouseId=${warehouse.id}`).then(r => r.json()),
      fetch('/api/products').then(r => r.json()),
    ]).then(([inv, prods]) => {
      const invList = Array.isArray(inv) ? inv : [];
      const enriched = invList.map((item: any) => {
        const p = (prods || []).find((p: any) => p.id === item.productId) || {};
        return {
          ...item,
          productName: p.name || item.productId,
          sku: p.sku || '',
          unitType: p.unitType || '',
          price: p.price || 0,
        };
      });
      setItems(enriched);
    }).catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [warehouse.id]);

  const totalValue = items.reduce((s, i) => s + (i.price * i.availableQuantity), 0);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-3xl p-6 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100 flex items-center gap-2">
              <FiPackage className="w-5 h-5 text-blue-600" />
              {warehouse.name}
            </h2>
            <p className="text-sm text-gray-500 dark:text-slate-400">{warehouse.location} · {items.length} products</p>
          </div>
          <button type="button" aria-label="Close warehouse details" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700">
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <FiLoader className="w-6 h-6 animate-spin text-blue-600" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-gray-400">No inventory records for this warehouse.</div>
        ) : (
          <div className="overflow-y-auto flex-1">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700 text-sm">
              <thead className="bg-gray-50 dark:bg-slate-700 sticky top-0">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Available</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Reserved</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Total</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {items.map((item: any) => (
                  <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-slate-700">
                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-900 dark:text-slate-100">{item.productName}</div>
                      {item.sku && <div className="text-xs text-gray-400">{item.sku} · {item.unitType}</div>}
                    </td>
                    <td className="px-4 py-3 text-center text-green-700 font-semibold">{item.availableQuantity}</td>
                    <td className="px-4 py-3 text-center text-yellow-600">{item.reservedQuantity}</td>
                    <td className="px-4 py-3 text-center text-gray-900 dark:text-slate-100">{item.totalQuantity}</td>
                    <td className="px-4 py-3 text-center text-gray-700 dark:text-slate-300">
                      {item.price > 0 ? `₹${(item.price * item.availableQuantity).toLocaleString('en-IN')}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-gray-50 dark:bg-slate-700">
                  <td colSpan={4} className="px-4 py-3 text-sm font-semibold text-gray-700 dark:text-slate-300">Total Value</td>
                  <td className="px-4 py-3 text-center text-sm font-bold text-blue-700 dark:text-blue-400">₹{totalValue.toLocaleString('en-IN')}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function ArchiveConfirmModal({ onConfirm, onCancel, isLoading }: { onConfirm: () => void; onCancel: () => void; isLoading?: boolean }) {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-gray-900">Archive Warehouse</h2>
          <button type="button" aria-label="Close archive confirmation" onClick={onCancel} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <p className="text-gray-600 mb-6">
          Archive this warehouse? It will be hidden from the active list but all stock data is preserved.
        </p>
        <div className="flex gap-3">
          <button
            onClick={onConfirm}
            disabled={isLoading}
            className="flex-1 bg-orange-600 text-white py-2 rounded-lg hover:bg-orange-700 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? 'Archiving...' : 'Archive'}
          </button>
          <button
            onClick={onCancel}
            className="flex-1 bg-gray-200 text-gray-700 py-2 rounded-lg hover:bg-gray-300 font-medium"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function WarehouseModal({ warehouse, projects = [], onClose, onSave }: {
  warehouse: Warehouse | null;
  projects?: { id: string; name: string; code?: string }[];
  onClose: () => void;
  onSave: (warehouse: Warehouse) => void;
}) {
  const singleProjectId = projects.length === 1 ? projects[0].id : '';
  const [formData, setFormData] = useState(() => warehouseFormValues(warehouse, singleProjectId));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const url = warehouse ? `/api/warehouses/${warehouse.id}` : '/api/warehouses';
      const method = warehouse ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(warehouseFormValues(formData)),
      });
      const data = await response.json().catch(() => null);
      if (response.ok) {
        onSave(data);
      } else {
        setSaveError((data && data.error) || `Failed to save warehouse (${response.status})`);
      }
    } catch (error) {
      console.error('Failed to save warehouse:', error);
      setSaveError('Failed to save warehouse.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold">{warehouse ? 'Edit Warehouse' : 'Add Warehouse'}</h2>
          <button type="button" aria-label="Close warehouse form" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          {saveError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{saveError}</div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Warehouse name *</span>
              <input type="text" placeholder="Warehouse Name *" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" required />
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">{warehouse?.code ? "Warehouse code *" : "Warehouse code (auto on create)"}</span>
              <input type="text" placeholder={warehouse?.code ? "Warehouse Code *" : "Warehouse Code (auto on create)"} required={Boolean(warehouse?.code)} value={formData.code ?? ''} onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Project *</span>
              <select value={formData.projectId ?? ''} onChange={(e) => setFormData({ ...formData, projectId: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" required>
                <option value="">Select Project *</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Warehouse type</span>
              <select value={formData.warehouseType ?? 'MAIN'} onChange={(e) => setFormData({ ...formData, warehouseType: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500">
                {['MAIN', 'STORE', 'SITE', 'TRANSIT', 'SCRAP', 'QUARANTINE'].map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Location *</span>
              <input type="text" placeholder="Location *" value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" required />
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Manager name</span>
              <input type="text" placeholder="Manager Name" value={formData.manager} onChange={(e) => setFormData({ ...formData, manager: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Maximum capacity</span>
              <input type="number" min={0} placeholder="Maximum Capacity" value={formData.capacity} onChange={(e) => setFormData({ ...formData, capacity: parseInt(e.target.value) || 0 })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Capacity unit</span>
              <select value={formData.capacityUnit ?? 'UNITS'} onChange={(e) => setFormData({ ...formData, capacityUnit: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500">
                {['UNITS', 'KG', 'M3', 'PALLETS', 'LOCATIONS'].map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Capacity mode</span>
              <select value={formData.capacityMode ?? 'QUANTITY'} onChange={(e) => setFormData({ ...formData, capacityMode: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500">
                <option value="QUANTITY">Capacity Mode: Quantity</option>
                <option value="WEIGHT">Capacity Mode: Weight</option>
                <option value="VOLUME">Capacity Mode: Volume</option>
                <option value="PALLETS">Capacity Mode: Pallet positions</option>
                <option value="LOCATIONS">Capacity Mode: Storage locations</option>
              </select>
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Warning threshold (%)</span>
              <input type="number" min={1} max={100} placeholder="Warning threshold %" value={formData.warningThreshold ?? 80} onChange={(e) => setFormData({ ...formData, warningThreshold: parseInt(e.target.value) || 80 })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </label>
            <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
              <span className="block">Capacity enforcement</span>
              <select value={formData.enforcement ?? 'WARN'} onChange={(e) => setFormData({ ...formData, enforcement: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500">
                <option value="WARN">Enforcement: Warning only</option>
                <option value="STRICT">Enforcement: Strict (block overflow)</option>
              </select>
            </label>
            <label className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 select-none">
              <input type="checkbox" checked={Number(formData.binTracking) === 1} onChange={(e) => setFormData({ ...formData, binTracking: e.target.checked ? 1 : 0 })} className="h-4 w-4" />
              Enable bin tracking
            </label>
          </div>
          <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
            <span className="block">Address</span>
            <textarea placeholder="Address" value={formData.address ?? ''} onChange={(e) => setFormData({ ...formData, address: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" rows={3} />
          </label>
          <p className="text-xs text-gray-500">Current usage and utilization are calculated automatically from physical stock. Remaining = Capacity − Usage.</p>
          <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-slate-300">
            <span className="block">Status</span>
            <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500">
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </label>
          <div className="flex space-x-2">
            <button type="submit" disabled={saving}
              className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2">
              {saving ? <><FiLoader className="w-4 h-4 animate-spin" />Saving...</> : <>{warehouse ? 'Update' : 'Add'} Warehouse</>}
            </button>
            <button type="button" onClick={onClose} className="flex-1 bg-gray-300 text-gray-700 py-2 rounded-lg hover:bg-gray-400">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
