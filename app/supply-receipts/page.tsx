'use client';

import { MAX_UPLOAD_MB, prepareUpload } from '@/lib/prepareUpload';
import { useEffect, useState } from 'react';
import { FiPlus, FiEdit, FiTrash2, FiSearch, FiPaperclip, FiExternalLink, FiX, FiLoader } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

const CACHE_KEY = 'erp-supply-receipts';

function readCache<T>(): T[] | null {
  try {
    const raw = null as string|null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeCache<T>(list: T[]) {
  try { void list; } catch {}
}

interface ReceiptItem {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
}

interface SupplyReceipt {
  id: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  warehouseName: string;
  dateTime: string;
  verifiedBy: string;
  totalAmount: number;
  gatePassNumber: string;
  items: ReceiptItem[];
  receiptFile: string;
  createdAt: string;
}

interface Supplier { id: string; name: string; }
interface Warehouse { id: string; name: string; status?: string; }
interface Product { id: string; name: string; }

export default function SupplyReceiptsPage() {
  const [receipts, setReceipts] = useState<SupplyReceipt[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SupplyReceipt | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { canDo } = useAuth();

  useEffect(() => {
    // Always fetch receipts fresh — stale cache causes "not found" errors on edit/delete
    Promise.all([
      fetch('/api/supply-receipts').then(r => r.json()),
      fetch('/api/suppliers').then(r => r.json()),
      fetch('/api/warehouses').then(r => r.json()),
      fetch('/api/products').then(r => r.json()),
    ]).then(([rcpts, supps, whs, prods]) => {
      const list = Array.isArray(rcpts) ? rcpts : [];
      setReceipts(list);
      writeCache(list);
      setSuppliers(Array.isArray(supps) ? supps : (supps.suppliers || []));
      setWarehouses(Array.isArray(whs) ? whs : (whs.warehouses || []));
      setProducts(Array.isArray(prods) ? prods : (prods.products || []));
    }).catch(error => {
      console.error('Failed to load data:', error);
    }).finally(() => setLoading(false));
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this supply receipt?')) return;
    setError(null);
    setDeletingId(id);
    const previous = receipts;
    const updated = receipts.filter(r => r.id !== id);
    setReceipts(updated);
    writeCache(updated);
    try {
      const res = await fetch(`/api/supply-receipts/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`${res.status}`);
    } catch {
      setReceipts(previous);
      writeCache(previous);
      setError('Failed to delete receipt. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const filtered = receipts
    .filter(r => ['supplierName', 'warehouseName', 'gatePassNumber'].some(f => String((r as any)[f] ?? '').toLowerCase().includes(searchTerm.toLowerCase())))
    .sort((a, b) => {
      if (!sortKey) return 0;
      const getValue = (r: SupplyReceipt) => sortKey === 'receiptFile' ? (r.receiptFile ? 1 : 0) : (r as any)[sortKey];
      const av = getValue(a), bv = getValue(b);
      const an = Number(av), bn = Number(bv);
      const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
      const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-blue-600" />
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="erp-page-title">Supply Receipts</h1>
          <p className="mt-2 text-gray-600 dark:text-slate-400">Record goods received from suppliers at site warehouses.</p>
        </div>
        {canDo('supply-receipts', 'add') && (
        <button
          onClick={() => { setEditing(null); setShowModal(true); }}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center space-x-2 shrink-0"
        >
          <FiPlus className="w-4 h-4" />
          <span>Add Receipt</span>
        </button>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-4 py-3 text-sm">
          <span>{error}</span>
          <button aria-label="Dismiss message" onClick={() => setError(null)} className="shrink-0 text-red-500 hover:text-red-700">
            <FiX className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow-md p-6">
        <div className="relative">
          <FiSearch className="absolute left-3 top-3 text-gray-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Search by supplier, warehouse, or gate pass..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100"
          />
        </div>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700">
            <thead className="bg-gray-50 dark:bg-slate-700">
              <tr>
                <th onClick={() => handleSort('id')} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Receipt ID {sortKey === 'id' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('supplierName')} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Supplier {sortKey === 'supplierName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('warehouseName')} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Warehouse {sortKey === 'warehouseName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('dateTime')} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Date {sortKey === 'dateTime' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('totalAmount')} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide hidden md:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Amount (₹) {sortKey === 'totalAmount' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('gatePassNumber')} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide hidden md:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Gate Pass {sortKey === 'gatePassNumber' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('receiptFile')} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Receipt {sortKey === 'receiptFile' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-slate-800 divide-y divide-gray-200 dark:divide-slate-700">
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="px-6 py-10 text-center text-gray-400">No receipts found.</td></tr>
              )}
              {filtered.map(r => (
                <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-slate-700">
                  <td className="px-4 py-4 text-xs text-gray-500 dark:text-slate-400 font-mono hidden sm:table-cell">{r.id}</td>
                  <td className="px-4 py-4 text-sm font-medium text-gray-900 dark:text-slate-100">{r.supplierName}</td>
                  <td className="px-4 py-4 text-sm text-gray-500 dark:text-slate-400 hidden sm:table-cell">{r.warehouseName}</td>
                  <td className="px-4 py-4 text-sm text-gray-500 dark:text-slate-400 hidden sm:table-cell">
                    {new Date(r.dateTime).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-4 text-sm text-gray-900 dark:text-slate-100 hidden md:table-cell">₹{r.totalAmount.toLocaleString('en-IN')}</td>
                  <td className="px-4 py-4 text-sm text-gray-500 dark:text-slate-400 hidden md:table-cell">{r.gatePassNumber || '—'}</td>
                  <td className="px-4 py-4 text-sm">
                    {r.receiptFile ? (
                      <a href={r.receiptFile} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800 flex items-center gap-1">
                        <FiPaperclip className="w-3 h-3" /><FiExternalLink className="w-3 h-3" />
                      </a>
                    ) : <span className="text-gray-400">—</span>}
                  </td>
                  <td className="px-4 py-4 text-sm space-x-2">
                    {canDo('supply-receipts', 'edit') && (
                    <button aria-label="Edit" onClick={() => { setEditing(r); setShowModal(true); }} className="text-blue-600 hover:text-blue-800 inline-block">
                      <FiEdit className="w-4 h-4" />
                    </button>
                    )}
                    {canDo('supply-receipts', 'delete') && (
                    <button onClick={() => handleDelete(r.id)} disabled={deletingId === r.id} className="text-red-600 hover:text-red-800 inline-block disabled:opacity-50">
                      {deletingId === r.id ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiTrash2 className="w-4 h-4" />}
                    </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <ReceiptModal
          receipt={editing}
          suppliers={suppliers}
          warehouses={warehouses}
          products={products}
          onClose={() => { setShowModal(false); setEditing(null); }}
          onSave={saved => {
            setReceipts(prev => {
              const updated = editing
                ? prev.map(r => r.id === saved.id ? saved : r)
                : [...prev, saved];
              writeCache(updated);
              return updated;
            });
            setShowModal(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function ReceiptModal({ receipt, suppliers, warehouses, products, onClose, onSave }: {
  receipt: SupplyReceipt | null;
  suppliers: Supplier[];
  warehouses: Warehouse[];
  products: Product[];
  onClose: () => void;
  onSave: (r: SupplyReceipt) => void;
}) {
  const now = new Date();
  const localISO = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const [form, setForm] = useState({
    supplierId: receipt?.supplierId || '',
    supplierName: receipt?.supplierName || '',
    warehouseId: receipt?.warehouseId || '',
    warehouseName: receipt?.warehouseName || '',
    dateTime: receipt?.dateTime ? receipt.dateTime.slice(0, 16) : localISO,
    verifiedBy: receipt?.verifiedBy || '',
    totalAmount: receipt?.totalAmount?.toString() || '',
    gatePassNumber: receipt?.gatePassNumber || '',
    items: receipt?.items || [] as ReceiptItem[],
  });
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showItems, setShowItems] = useState((receipt?.items?.length || 0) > 0);
  const [dupWarning, setDupWarning] = useState<string | null>(null);

  const setSupplier = (id: string) => {
    const s = suppliers.find(s => s.id === id);
    setForm(f => ({ ...f, supplierId: id, supplierName: s?.name || '' }));
  };

  const setWarehouse = (id: string) => {
    const w = warehouses.find(w => w.id === id);
    setForm(f => ({ ...f, warehouseId: id, warehouseName: w?.name || '' }));
  };

  const UNIT_OPTIONS = ['PCS', 'KG', 'BOX', 'LTR', 'MTR', 'BAG', 'TON'];

  const addItem = () => setForm(f => ({ ...f, items: [...f.items, { productId: '', productName: '', quantity: 0, unit: '' }] }));
  const removeItem = (i: number) => setForm(f => ({ ...f, items: f.items.filter((_, idx) => idx !== i) }));

  const updateItem = (i: number, field: keyof ReceiptItem, value: string | number) => {
    if (field === 'productId' && value) {
      const isDup = form.items.some((item, idx) => idx !== i && item.productId === value);
      if (isDup) {
        const name = products.find(p => p.id === value)?.name || 'This product';
        setDupWarning(`${name} is already added. Remove the duplicate row or adjust its quantity.`);
        return;
      }
    }
    setDupWarning(null);
    setForm(f => {
      const items = [...f.items];
      if (field === 'productId') {
        const p = products.find(p => p.id === value);
        items[i] = { ...items[i], productId: value as string, productName: p?.name || '' };
      } else {
        items[i] = { ...items[i], [field]: value };
      }
      return { ...f, items };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setUploadError(null);
    try {
      const payload = { ...form, dateTime: form.dateTime + ':00', totalAmount: Number(form.totalAmount) };
      const url = receipt ? `/api/supply-receipts/${receipt.id}` : '/api/supply-receipts';
      const method = receipt ? 'PUT' : 'POST';
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 404) {
          // Receipt no longer exists in DB — clear stale cache and close modal
          try { sessionStorage.removeItem('erp-supply-receipts'); } catch {}
          setUploadError('This receipt no longer exists. The list will refresh.');
          setTimeout(() => { onClose(); window.location.reload(); }, 1500);
          return;
        }
        setUploadError(errData.detail || errData.error || 'Failed to save receipt. Please try again.');
        return;
      }
      const saved: SupplyReceipt = await res.json();

      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('receiptId', saved.id);
        const upRes = await fetch('/api/supply-receipts/upload', { method: 'POST', body: fd });
        if (upRes.ok) {
          const { filePath } = await upRes.json();
          saved.receiptFile = filePath;
        } else {
          const err = await upRes.json().catch(() => ({}));
          setUploadError(`Document upload failed: ${err.error || upRes.status}. Receipt was saved without the file.`);
        }
      }
      onSave(saved);
    } catch (error) {
      console.error('Failed to save receipt:', error);
      setUploadError('An error occurred. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-sm";

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">{receipt ? 'Edit' : 'Add'} Supply Receipt</h2>
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Supplier *</label>
              <select aria-label="Supplier" value={form.supplierId} onChange={e => setSupplier(e.target.value)} required className={inputCls}>
                <option value="">Select Supplier</option>
                {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Warehouse *</label>
              <select aria-label="Warehouse" value={form.warehouseId} onChange={e => setWarehouse(e.target.value)} required className={inputCls}>
                <option value="">Select Warehouse</option>
                {warehouses.filter(w => w.status !== 'ARCHIVED').map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Date & Time *</label>
              <input type="datetime-local" value={form.dateTime} onChange={e => setForm({ ...form, dateTime: e.target.value })} required className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Verified By *</label>
              <input type="text" value={form.verifiedBy} onChange={e => setForm({ ...form, verifiedBy: e.target.value })} required className={inputCls} placeholder="Name of verifier" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Total Amount (₹) *</label>
              <input type="number" min="0" value={form.totalAmount} onChange={e => setForm({ ...form, totalAmount: e.target.value })} required className={inputCls} placeholder="e.g. 45000" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Gate Pass Number <span className="text-gray-400 text-xs">(optional)</span></label>
              <input type="text" value={form.gatePassNumber} onChange={e => setForm({ ...form, gatePassNumber: e.target.value })} className={inputCls} placeholder="e.g. GP-2026-001" />
            </div>
          </div>

          {/* Items — collapsible optional section */}
          <div className="border border-gray-200 dark:border-slate-600 rounded-lg overflow-hidden">
            <button type="button" onClick={() => setShowItems(!showItems)}
              className="w-full flex justify-between items-center px-4 py-3 bg-gray-50 dark:bg-slate-700 text-left">
              <span className="text-sm font-medium text-gray-700 dark:text-slate-300">
                Items Received <span className="text-xs text-gray-400 font-normal ml-1">(optional — can be added later)</span>
              </span>
              <span className="text-blue-600 text-sm">{showItems ? '▲ Hide' : '▼ Add Items'}</span>
            </button>
            {showItems && (
              <div className="p-3">
                {dupWarning && (
                  <div className="flex items-start gap-2 mb-2 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-300 dark:border-yellow-700 text-yellow-800 dark:text-yellow-300 rounded-lg px-3 py-2 text-xs">
                    <span>⚠ {dupWarning}</span>
                    <button type="button" onClick={() => setDupWarning(null)} className="ml-auto shrink-0 text-yellow-600 hover:text-yellow-800">✕</button>
                  </div>
                )}
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-slate-700">
                      <th className="px-2 py-2 text-left font-medium text-gray-600 dark:text-slate-300">Product</th>
                      <th className="px-2 py-2 text-left font-medium text-gray-600 dark:text-slate-300 w-24">Qty</th>
                      <th className="px-2 py-2 text-left font-medium text-gray-600 dark:text-slate-300 w-24">Unit</th>
                      <th className="w-8"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.items.map((item, i) => (
                      <tr key={i}>
                        <td className="px-1 py-1">
                          <select aria-label="Product" value={item.productId} onChange={e => updateItem(i, 'productId', e.target.value)}
                            className="w-full px-2 py-1 border border-gray-300 dark:border-slate-600 rounded focus:ring-1 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-xs">
                            <option value="">Select Product</option>
                            {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </td>
                        <td className="px-1 py-1">
                          <input type="number" min="1" value={item.quantity || ''}
                            onChange={e => updateItem(i, 'quantity', Number(e.target.value))}
                            placeholder="0"
                            className="w-full px-2 py-1 border border-gray-300 dark:border-slate-600 rounded focus:ring-1 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-xs" />
                        </td>
                        <td className="px-1 py-1">
                          <select aria-label="Unit" value={item.unit} onChange={e => updateItem(i, 'unit', e.target.value)}
                            className="w-full px-2 py-1 border border-gray-300 dark:border-slate-600 rounded focus:ring-1 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-xs">
                            <option value="">Select Unit</option>
                            {UNIT_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
                          </select>
                        </td>
                        <td className="px-1 py-1 text-center">
                          <button type="button" onClick={() => removeItem(i)} className="text-red-500 hover:text-red-700 text-xs">✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="button" onClick={addItem}
                  className="mt-2 text-sm text-blue-600 hover:text-blue-800 flex items-center gap-1">
                  <FiPlus className="w-3 h-3" /> Add Row
                </button>
              </div>
            )}
          </div>

          {/* File upload */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">
              Upload Receipt <span className="text-gray-400 text-xs">(optional — PDF, JPG, PNG, max {MAX_UPLOAD_MB} MB; larger photos are reduced)</span>
            </label>
            {receipt?.receiptFile && !file && (
              <p className="text-xs text-green-600 mb-1">Current file: <a href={receipt.receiptFile} target="_blank" rel="noopener noreferrer" className="underline">view</a></p>
            )}
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={async (e) => {
                const input = e.currentTarget;
                setUploadError('');
                try { setFile(input.files?.[0] ? await prepareUpload(input.files[0]) : null); }
                catch (err) { input.value = ''; setFile(null); setUploadError((err as Error).message); }
              }}
              className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100" />
          </div>

          {uploadError && (
            <div className="flex items-start gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-3 py-2 text-sm">
              <FiX className="w-4 h-4 mt-0.5 shrink-0 cursor-pointer" onClick={() => setUploadError(null)} />
              <span>{uploadError}</span>
            </div>
          )}

          <div className="flex space-x-3 pt-2">
            <button type="submit" disabled={saving}
              className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving...' : receipt ? 'Update Receipt' : 'Save Receipt'}
            </button>
            <button type="button" onClick={onClose}
              className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2 rounded-lg hover:bg-gray-300 dark:hover:bg-slate-600">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
