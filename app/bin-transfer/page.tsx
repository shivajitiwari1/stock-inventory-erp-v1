'use client';
import PageLoader from '@/components/PageLoader';

import { useEffect, useMemo, useState } from 'react';
import { FiArrowRight, FiCheckCircle, FiXCircle } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface Option { id: string; name: string; [k: string]: unknown }
interface BinOption extends Option { warehouseId?: string; locationId?: string }
interface LocationOption extends Option { warehouseId?: string }
interface WarehouseOption extends Option { projectId?: string; binTracking?: number }
interface ProductOption extends Option { unitType?: string }

const selectCls = 'w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100';

export default function BinTransferPage() {
  const { canDo } = useAuth();
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<Option[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [bins, setBins] = useState<BinOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);

  const [projectId, setProjectId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [fromLocationId, setFromLocationId] = useState('');
  const [fromBinId, setFromBinId] = useState('');
  const [toLocationId, setToLocationId] = useState('');
  const [toBinId, setToBinId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');

  const [sourceStock, setSourceStock] = useState<Record<string, unknown>[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [reconcile, setReconcile] = useState<Record<string, unknown>[]>([]);

  useEffect(() => {
    Promise.all([
      fetch('/api/projects/context').then(r => r.json()).catch(() => ({})),
      fetch('/api/warehouses?includeArchived=0').then(r => r.json()).catch(() => []),
      fetch('/api/masters/warehouse-locations').then(r => r.json()).catch(() => []),
      fetch('/api/masters/bins').then(r => r.json()).catch(() => []),
      fetch('/api/products').then(r => r.json()).catch(() => []),
    ]).then(([proj, whs, locs, bns, prods]) => {
      setProjects(Array.isArray(proj?.projects) ? proj.projects : []);
      setWarehouses(Array.isArray(whs) ? whs : []);
      setLocations(Array.isArray(locs) ? locs : []);
      setBins(Array.isArray(bns) ? bns : []);
      setProducts(Array.isArray(prods) ? prods : []);
    }).finally(() => setLoading(false));
  }, []);

  const loadReconcile = () => {
    fetch('/api/bin-transfers').then(r => r.json()).then(d => setReconcile(Array.isArray(d) ? d : [])).catch(() => setReconcile([]));
  };
  useEffect(loadReconcile, []);

  const projectWarehouses = useMemo(
    () => warehouses.filter(w => w.binTracking === 1 || Number(w.binTracking) === 1).filter(w => !projectId || String(w.projectId ?? '') === projectId),
    [warehouses, projectId]
  );
  const whLocations = useMemo(() => locations.filter(l => !warehouseId || String(l.warehouseId ?? '') === warehouseId), [locations, warehouseId]);
  const binsFor = (locationId: string) => bins.filter(b =>
    (!warehouseId || String(b.warehouseId ?? '') === warehouseId) &&
    (locationId ? String(b.locationId ?? '') === locationId : true)
  );

  useEffect(() => {
    if (!fromBinId) { setSourceStock([]); return; }
    fetch(`/api/bin-transfers?binId=${fromBinId}`).then(r => r.json()).then(d => setSourceStock(Array.isArray(d) ? d : [])).catch(() => setSourceStock([]));
  }, [fromBinId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setSaving(true);
    try {
      const res = await fetch('/api/bin-transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromBinId, toBinId, productId, quantity: Number(quantity), reason }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setMessage({ ok: true, text: 'Bin transfer posted. Warehouse total unchanged.' });
        setQuantity('');
        loadReconcile();
        if (fromBinId) fetch(`/api/bin-transfers?binId=${fromBinId}`).then(r => r.json()).then(d => setSourceStock(Array.isArray(d) ? d : [])).catch(() => {});
      } else {
        setMessage({ ok: false, text: (data && data.error) || `Transfer failed (${res.status})` });
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="erp-page-title">Bin Transfer</h1>
        <p className="mt-2 text-gray-600 dark:text-slate-400">Move stock between bins of the same warehouse. Warehouse totals do not change.</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-6">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700 dark:text-slate-300">Project</span>
              <select className={selectCls} value={projectId} onChange={e => { setProjectId(e.target.value); setWarehouseId(''); setFromBinId(''); setToBinId(''); }}>
                <option value="">Select Project</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700 dark:text-slate-300">Warehouse (bin tracking)</span>
              <select className={selectCls} value={warehouseId} onChange={e => { setWarehouseId(e.target.value); setFromBinId(''); setToBinId(''); setFromLocationId(''); setToLocationId(''); }} required>
                <option value="">Select Warehouse</option>
                {projectWarehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <fieldset className="border border-gray-200 dark:border-slate-600 rounded-lg p-4">
              <legend className="px-2 text-sm font-semibold text-gray-700 dark:text-slate-300">From</legend>
              <div className="space-y-3">
                <select aria-label="From location" className={selectCls} value={fromLocationId} onChange={e => { setFromLocationId(e.target.value); setFromBinId(''); }}>
                  <option value="">Location (optional)</option>
                  {whLocations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <select aria-label="From bin" className={selectCls} value={fromBinId} onChange={e => setFromBinId(e.target.value)} required>
                  <option value="">Select Source Bin</option>
                  {binsFor(fromLocationId).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                {sourceStock.length > 0 && (
                  <div className="text-xs text-gray-500 dark:text-slate-400">
                    {sourceStock.map(s => <div key={String(s.id)}>{String(s.productName ?? s.productId)}: <b>{String(s.availableQuantity)}</b> available</div>)}
                  </div>
                )}
              </div>
            </fieldset>

            <fieldset className="border border-gray-200 dark:border-slate-600 rounded-lg p-4">
              <legend className="px-2 text-sm font-semibold text-gray-700 dark:text-slate-300">To</legend>
              <div className="space-y-3">
                <select aria-label="To location" className={selectCls} value={toLocationId} onChange={e => { setToLocationId(e.target.value); setToBinId(''); }}>
                  <option value="">Location (optional)</option>
                  {whLocations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <select aria-label="To bin" className={selectCls} value={toBinId} onChange={e => setToBinId(e.target.value)} required>
                  <option value="">Select Destination Bin</option>
                  {binsFor(toLocationId).filter(b => b.id !== fromBinId).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            </fieldset>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700 dark:text-slate-300">Product</span>
              <select className={selectCls} value={productId} onChange={e => setProductId(e.target.value)} required>
                <option value="">Select Product</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700 dark:text-slate-300">Quantity</span>
              <input type="number" min={1} step={1} className={selectCls} value={quantity} onChange={e => setQuantity(e.target.value)} required />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700 dark:text-slate-300">Reason</span>
              <input type="text" className={selectCls} value={reason} onChange={e => setReason(e.target.value)} placeholder="Optional note" />
            </label>
          </div>

          {message && (
            <div className={`rounded-lg px-4 py-3 text-sm ${message.ok ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>{message.text}</div>
          )}

          {canDo('warehouses', 'edit') || canDo('warehouses', 'add') ? (
            <button type="submit" disabled={saving} className="bg-blue-600 text-white px-5 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2">
              <FiArrowRight className="w-4 h-4" /> {saving ? 'Posting…' : 'Post Bin Transfer'}
            </button>
          ) : (
            <p className="text-sm text-gray-500">You do not have permission to post bin transfers.</p>
          )}
        </form>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 dark:border-slate-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">Bin ↔ Warehouse Reconciliation</h2>
          <p className="text-sm text-gray-500 dark:text-slate-400">Sum of bin balances must equal warehouse inventory totals.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700 text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Warehouse</th>
                <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Inventory Total</th>
                <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Bin Total</th>
                <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Difference</th>
                <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
              {reconcile.length === 0 && <tr><td colSpan={5} className="px-6 py-8 text-center text-gray-400">No bin-tracked warehouses yet.</td></tr>}
              {reconcile.map(r => (
                <tr key={String(r.warehouseId)}>
                  <td className="px-6 py-3 font-medium text-gray-900 dark:text-slate-100">{String(r.warehouseName)}</td>
                  <td className="px-6 py-3 text-center">{String(r.inventoryTotal)}</td>
                  <td className="px-6 py-3 text-center">{String(r.binTotal)}</td>
                  <td className="px-6 py-3 text-center">{String(r.difference)}</td>
                  <td className="px-6 py-3 text-center">
                    {r.reconciled
                      ? <span className="inline-flex items-center gap-1 text-green-600"><FiCheckCircle /> Reconciled</span>
                      : <span className="inline-flex items-center gap-1 text-red-600"><FiXCircle /> Mismatch</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
