'use client';
import PageLoader from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthContext';
import { FiPlus, FiEdit, FiTrash2, FiX, FiLoader, FiSearch, FiDownload } from 'react-icons/fi';

interface Transfer {
  id: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  fromProjectId?: string | null;
  toProjectId?: string | null;
  productName: string;
  unit?: string | null;
  quantity: number;
  receivedQty?: number;
  status: string;
  date: string;
}

interface Warehouse {
  id: string;
  name: string;
  status?: string;
}

interface Product {
  id: string;
  name: string;
}

const CACHE_KEY = 'erp-stock-transfers';

function readCache<T>(): T[] | null {
  try {
    const raw = null as string|null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeCache<T>(list: T[]) {
  try { void list; } catch {}
}

export default function StockTransfersPage() {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string; code?: string }[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const { canDo } = useAuth();
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingTransfer, setEditingTransfer] = useState<Transfer | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [gatePassTransfer, setGatePassTransfer] = useState<Transfer | null>(null);
  const [projectFilter, setProjectFilter] = useState('');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [receiveTransfer, setReceiveTransfer] = useState<Transfer | null>(null);
  const [receiveQty, setReceiveQty] = useState('');

  const loadTransfers = useCallback(async () => {
    try {
      const res = await fetch('/api/stock-transfers' + (projectFilter ? `?projectId=${encodeURIComponent(projectFilter)}` : ''));
      const list = await res.json();
      const safe = Array.isArray(list) ? list : [];
      setTransfers(safe);
      writeCache(safe);
    } catch {
      // keep the current list on network errors
    }
  }, [projectFilter]);

  const transition = useCallback(async (transfer: Transfer, status: string, extra: Record<string, unknown> = {}) => {
    setError(null);
    setActionBusy(transfer.id);
    try {
      const res = await fetch(`/api/stock-transfers/${transfer.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not update transfer');
        return false;
      }
      await loadTransfers();
      return true;
    } catch {
      setError('Could not update transfer. Please try again.');
      return false;
    } finally {
      setActionBusy(null);
    }
  }, [loadTransfers]);

  const reverseTransfer = useCallback(async (transfer: Transfer) => {
    if (!window.confirm(`Reverse transfer ${transfer.id}? Posted stock (including received quantity) will be returned to the source warehouse.`)) return;
    setError(null);
    setActionBusy(transfer.id);
    try {
      const reason = window.prompt('Reason for reversal (optional):') ?? '';
      const res = await fetch(`/api/stock-transfers/${transfer.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reverse', reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'Could not reverse transfer'); return; }
      await loadTransfers();
    } finally {
      setActionBusy(null);
    }
  }, [loadTransfers]);

  const submitReceive = useCallback(async () => {
    if (!receiveTransfer) return;
    const remaining = Number(receiveTransfer.quantity) - Number(receiveTransfer.receivedQty ?? 0);
    const qty = Number(receiveQty);
    if (!Number.isFinite(qty) || qty <= 0 || qty > remaining) {
      setError(`Enter a quantity between 1 and ${remaining}`);
      return;
    }
    const ok = await transition(receiveTransfer, qty >= remaining ? 'RECEIVED' : 'PARTIALLY_RECEIVED', { receiveQty: qty });
    if (ok) { setReceiveTransfer(null); setReceiveQty(''); }
  }, [receiveTransfer, receiveQty, transition]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [whRes, prRes] = await Promise.all([
          fetch('/api/warehouses'),
          fetch('/api/products'),
        ]);
        const [whData, prData] = await Promise.all([whRes.json(), prRes.json()]);
        setWarehouses(whData || []);
        setProducts(prData || []);
        fetch('/api/projects/context')
          .then((r) => (r.ok ? r.json() : { projects: [] }))
          .then((d) => setProjects(Array.isArray(d) ? d : (d.projects ?? [])))
          .catch(() => setProjects([]));
      } catch (error) {
        console.error('Failed to fetch transfers:', error);
      } finally {
        setLoading(false);
      }
    };
    loadTransfers();
    fetchData();
  }, [loadTransfers]);

  const warehouseName = (id: string) =>
    warehouses.find((w) => w.id === id)?.name || id;
  const projectName = (id?: string | null) =>
    !id ? 'Central' : (projects.find((p) => p.id === id)?.name || 'Unknown project');

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const filteredTransfers = transfers
    .filter(t => ['productName', 'status'].some(f => String((t as any)[f] ?? '').toLowerCase().includes(searchTerm.toLowerCase())))
    .sort((a, b) => {
      if (!sortKey) return 0;
      const getValue = (t: Transfer) => {
        if (sortKey === 'fromWarehouseId') return warehouseName(t.fromWarehouseId);
        if (sortKey === 'toWarehouseId') return warehouseName(t.toWarehouseId);
        return (t as any)[sortKey];
      };
      const av = getValue(a), bv = getValue(b);
      const an = Number(av), bn = Number(bv);
      const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
      const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this transfer?')) return;
    setError(null);
    setDeletingId(id);
    const previous = transfers;
    const updated = transfers.filter((t) => t.id !== id);
    setTransfers(updated);
    writeCache(updated);
    try {
      const res = await fetch(`/api/stock-transfers/${id}`, { method: 'DELETE' });
      // 404 means already deleted — treat as success, keep removed from UI
      if (!res.ok && res.status !== 404) throw new Error((await res.json().catch(() => null))?.error ?? 'Failed to delete. Please try again.');
    } catch (err) {
      setTransfers(previous);
      writeCache(previous);
      setError(err instanceof Error ? err.message : 'Failed to delete. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="erp-page-title">Stock Transfers</h1>
          <p className="mt-2 text-gray-600">Track stock transfers between warehouses and view transfer status.</p>
        </div>
        <button
          onClick={() => { setEditingTransfer(null); setShowModal(true); }}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center space-x-2 shrink-0"
        >
          <FiPlus className="w-4 h-4" />
          <span>New Transfer</span>
        </button>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-4 py-3 text-sm">
          <span>{error}</span>
          <button aria-label="Dismiss message" onClick={() => setError(null)} className="shrink-0 text-red-500 hover:text-red-700">
            <FiX className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-800">Total Transfers</h2>
          <p className="mt-3 text-3xl font-semibold text-gray-900">{transfers.length}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-800">Pending</h2>
          <p className="mt-3 text-3xl font-semibold text-yellow-600">
            {transfers.filter((t) => ['pending', 'draft', 'submitted', 'approved'].includes(String(t.status).toLowerCase())).length}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-800">In Transit</h2>
          <p className="mt-3 text-3xl font-semibold text-blue-600">
            {transfers.filter((t) => ['dispatched', 'in_transit', 'partially_received'].includes(String(t.status).toLowerCase())).length}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-800">Completed</h2>
          <p className="mt-3 text-3xl font-semibold text-green-600">
            {transfers.filter((t) => t.status === 'COMPLETED').length}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow-md p-6">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-slate-400">
            Project
            <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100">
              <option value="">All projects</option>
              {projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}{p.code ? ` (${p.code})` : ''}</option>)}
            </select>
          </label>
        </div>
        <div className="relative">
          <FiSearch className="absolute left-3 top-3 text-gray-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Search by product or status..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100"
          />
        </div>
      </div>

      <div className="rounded-xl bg-white shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-xl font-semibold text-gray-900">Transfer History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th onClick={() => handleSort('id')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Transfer ID {sortKey === 'id' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Source Project</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Destination Project</th>
                <th onClick={() => handleSort('fromWarehouseId')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">From {sortKey === 'fromWarehouseId' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('toWarehouseId')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">To {sortKey === 'toWarehouseId' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('productName')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Product {sortKey === 'productName' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('quantity')} className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Quantity {sortKey === 'quantity' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('status')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Status {sortKey === 'status' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('date')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Date {sortKey === 'date' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-6 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredTransfers.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-10 text-center text-gray-400">No transfers found.</td>
                </tr>
              ) : filteredTransfers.map((transfer) => (
                <tr key={transfer.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 text-sm font-medium text-gray-900 hidden sm:table-cell">{transfer.id}</td>
                  <td className="px-6 py-4 text-sm text-gray-500 hidden md:table-cell">{projectName(transfer.fromProjectId)}</td>
                  <td className="px-6 py-4 text-sm text-gray-500 hidden md:table-cell">{projectName(transfer.toProjectId)}</td>
                  <td className="px-6 py-4 text-sm text-gray-500 hidden sm:table-cell">{warehouseName(transfer.fromWarehouseId)}</td>
                  <td className="px-6 py-4 text-sm text-gray-500 hidden sm:table-cell">{warehouseName(transfer.toWarehouseId)}</td>
                  <td className="px-6 py-4 text-sm text-gray-900">{transfer.productName}</td>
                  <td className="px-6 py-4 text-sm text-center text-gray-900">
                    {transfer.quantity}
                    {Number(transfer.receivedQty ?? 0) > 0 && Number(transfer.receivedQty) !== Number(transfer.quantity) && (
                      <span className="block text-xs text-blue-600">{transfer.receivedQty} received</span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-sm">
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${
                      ['COMPLETED', 'RECEIVED'].includes(transfer.status) ? 'bg-green-100 text-green-700' :
                      ['DRAFT', 'SUBMITTED', 'APPROVED', 'PENDING'].includes(transfer.status) ? 'bg-yellow-100 text-yellow-700' :
                      ['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status) ? 'bg-blue-100 text-blue-700' :
                      'bg-red-100 text-red-700'
                    }`}>
                      {transfer.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500 hidden md:table-cell">
                    {new Date(transfer.date).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 text-sm space-x-2 text-center whitespace-nowrap">
                    {transfer.status === 'DRAFT' && canDo('stock-transfers', 'edit') && (
                      <button disabled={actionBusy === transfer.id} onClick={() => transition(transfer, 'SUBMITTED')} className="rounded bg-blue-600 px-2 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Submit</button>
                    )}
                    {transfer.status === 'SUBMITTED' && canDo('stock-transfers', 'approve') && (
                      <>
                        <button disabled={actionBusy === transfer.id} onClick={() => transition(transfer, 'APPROVED')} className="rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">Approve</button>
                        <button disabled={actionBusy === transfer.id} onClick={() => transition(transfer, 'REJECTED')} className="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50">Reject</button>
                      </>
                    )}
                    {transfer.status === 'APPROVED' && canDo('stock-transfers', 'post') && (
                      <button disabled={actionBusy === transfer.id} onClick={() => transition(transfer, 'DISPATCHED')} className="rounded bg-indigo-600 px-2 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">Dispatch</button>
                    )}
                    {['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(transfer.status) && canDo('stock-transfers', 'post') && (
                      <>
                        {transfer.status === 'DISPATCHED' && (
                          <button disabled={actionBusy === transfer.id} onClick={() => transition(transfer, 'IN_TRANSIT')} className="rounded bg-sky-600 px-2 py-1 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50">Mark In Transit</button>
                        )}
                        <button disabled={actionBusy === transfer.id} onClick={() => { setReceiveTransfer(transfer); setReceiveQty(String(Number(transfer.quantity) - Number(transfer.receivedQty ?? 0))); }} className="rounded bg-teal-600 px-2 py-1 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50">Receive</button>
                        <button disabled={actionBusy === transfer.id} onClick={() => reverseTransfer(transfer)} className="rounded border border-red-300 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">Reverse</button>
                      </>
                    )}
                    {transfer.status === 'RECEIVED' && canDo('stock-transfers', 'post') && (
                      <button disabled={actionBusy === transfer.id} onClick={() => transition(transfer, 'COMPLETED')} className="rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">Complete</button>
                    )}
                    {['RECEIVED', 'COMPLETED'].includes(transfer.status) && canDo('stock-transfers', 'post') && (
                      <button disabled={actionBusy === transfer.id} onClick={() => reverseTransfer(transfer)} className="rounded border border-red-300 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">Reverse</button>
                    )}
                    <a
                      href={`/stock-transfers/${transfer.id}/gate-pass`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-green-600 hover:text-green-800 inline-block"
                      title="Download gate pass"
                    >
                      <FiDownload className="w-4 h-4" />
                    </a>
                    {!['REVERSED', 'COMPLETED', 'CANCELLED'].includes(transfer.status) && (
                      <button
                        onClick={() => { setEditingTransfer(transfer); setShowModal(true); }}
                        className="text-blue-600 hover:text-blue-800 inline-block"
                        title="Edit transfer"
                      >
                        <FiEdit className="w-4 h-4" />
                      </button>
                    )}
                    {['DRAFT', 'SUBMITTED', 'REJECTED', 'APPROVED', 'CANCELLED'].includes(transfer.status) && canDo('stock-transfers', 'delete') && (
                      <button
                        aria-label="Delete"
                        onClick={() => handleDelete(transfer.id)}
                        disabled={!!deletingId}
                        className="text-red-600 hover:text-red-800 disabled:opacity-40 disabled:cursor-not-allowed inline-block"
                      >
                        {deletingId === transfer.id
                          ? <FiLoader className="w-4 h-4 animate-spin" />
                          : <FiTrash2 className="w-4 h-4" />}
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
        <TransferModal
          transfer={editingTransfer}
          warehouses={warehouses}
          projects={projects}
          products={products}
          onClose={() => { setShowModal(false); setEditingTransfer(null); }}
          onSave={(saved: Transfer) => {
            setTransfers(prev => {
              const updated = editingTransfer
                ? prev.map((t) => (t.id === saved.id ? saved : t))
                : [...prev, saved];
              writeCache(updated);
              return updated;
            });
            setShowModal(false);
            setEditingTransfer(null);
            // Newly created transfer: refresh list + show its gate pass.
            loadTransfers();
            if (!editingTransfer) setGatePassTransfer(saved);
          }}
        />
      )}

      {receiveTransfer && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setReceiveTransfer(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100">Receive Stock Transfer</h2>
              <button aria-label="Close" onClick={() => setReceiveTransfer(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2 text-sm mb-4">
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">Product</span><span className="font-medium text-gray-800 dark:text-slate-200">{receiveTransfer.productName}</span></div>
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">Transferred Qty</span><span className="text-gray-800 dark:text-slate-200">{receiveTransfer.quantity}</span></div>
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">Already Received</span><span className="text-gray-800 dark:text-slate-200">{Number(receiveTransfer.receivedQty ?? 0)}</span></div>
            </div>
            <label className="block">
              <span className="text-sm font-medium text-gray-700 dark:text-slate-300">Quantity received now *</span>
              <input
                type="number" min="1" step="1"
                max={Number(receiveTransfer.quantity) - Number(receiveTransfer.receivedQty ?? 0)}
                value={receiveQty}
                onChange={(e) => setReceiveQty(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg dark:bg-slate-700 dark:text-slate-100"
                autoFocus
              />
              <span className="mt-1 block text-xs text-gray-500 dark:text-slate-400">
                Remaining to receive: {Number(receiveTransfer.quantity) - Number(receiveTransfer.receivedQty ?? 0)}. Enter less than the remaining quantity to record a partial receipt.
              </span>
            </label>
            <div className="flex gap-2 mt-5">
              <button onClick={submitReceive} disabled={actionBusy === receiveTransfer.id} className="flex-1 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50">
                {actionBusy === receiveTransfer.id ? 'Posting…' : 'Post Receipt'}
              </button>
              <button onClick={() => setReceiveTransfer(null)} className="rounded-lg border border-gray-300 dark:border-slate-600 px-4 py-2.5 text-sm text-gray-600 dark:text-slate-300">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {gatePassTransfer && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => { setGatePassTransfer(null); loadTransfers(); }}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800 dark:text-slate-100">Gate Pass Generated</h2>
              <button aria-label="Close" onClick={() => { setGatePassTransfer(null); loadTransfers(); }} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">Gate Pass No</span><span className="font-semibold text-gray-800 dark:text-slate-200">GP-{gatePassTransfer.id.replace(/demo_?/gi, '').replace(/^[_-]+/, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()}</span></div>
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">From</span><span className="text-gray-800 dark:text-slate-200">{warehouseName(gatePassTransfer.fromWarehouseId)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">To</span><span className="text-gray-800 dark:text-slate-200">{warehouseName(gatePassTransfer.toWarehouseId)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">Material</span><span className="text-gray-800 dark:text-slate-200">{gatePassTransfer.productName}</span></div>
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">Quantity</span><span className="text-gray-800 dark:text-slate-200">{gatePassTransfer.quantity}</span></div>
              <div className="flex justify-between gap-3"><span className="text-gray-500 dark:text-slate-400">Status</span><span className="text-gray-800 dark:text-slate-200">{gatePassTransfer.status.replace(/_/g, ' ')}</span></div>
            </div>
            <div className="flex gap-2 mt-5">
              <a
                href={`/stock-transfers/${gatePassTransfer.id}/gate-pass`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg"
              >
                <FiDownload /> Download Gate Pass
              </a>
              <button onClick={() => { setGatePassTransfer(null); loadTransfers(); }} className="px-4 py-2.5 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TransferModal({ transfer, warehouses, projects, products, onClose, onSave }: any) {
  const [formData, setFormData] = useState(transfer || {
    fromWarehouseId: '',
    toWarehouseId: '',
    fromProjectId: '',
    toProjectId: '',
    transferType: 'INTERNAL',
    productName: '',
    unit: '',
    quantity: '',
    expectedReceiptDate: '',
    reason: '',
    remarks: '',
  });
  const [inventory, setInventory] = useState<any[]>([]);
  const [loadingInventory, setLoadingInventory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!formData.fromWarehouseId) { setInventory([]); return; }
    setLoadingInventory(true);
    fetch(`/api/inventory?warehouseId=${formData.fromWarehouseId}`)
      .then(r => r.json())
      .then(data => setInventory(Array.isArray(data) ? data : []))
      .catch(() => setInventory([]))
      .finally(() => setLoadingInventory(false));
  }, [formData.fromWarehouseId]);

  const activeWarehouses = warehouses.filter((w: any) => w.status !== 'ARCHIVED');
  const fromWarehouses = activeWarehouses.filter((w: any) => !formData.fromProjectId || w.projectId === formData.fromProjectId || Number(w.shared) === 1);
  const toWarehouses = activeWarehouses.filter((w: any) =>
    (!formData.toProjectId || w.projectId === formData.toProjectId || Number(w.shared) === 1) && w.id !== formData.fromWarehouseId);

  // Products with available stock in selected From Warehouse
  const availableProducts = formData.fromWarehouseId
    ? products.filter((p: any) => {
        const inv = inventory.find((i: any) => i.productId === p.id);
        return inv && inv.availableQuantity > 0;
      })
    : products;

  const selectedProduct = products.find((p: any) => p.name === formData.productName);
  const selectedInventory = selectedProduct
    ? inventory.find((i: any) => i.productId === selectedProduct.id)
    : null;
  const maxQty = selectedInventory?.availableQuantity ?? null;

  const unitPrice = selectedProduct?.price || 0;
  const totalPrice = unitPrice > 0 && formData.quantity ? unitPrice * Number(formData.quantity) : 0;

  const sameWarehouse = formData.fromWarehouseId && formData.toWarehouseId &&
    formData.fromWarehouseId === formData.toWarehouseId;
  const qtyExceedsStock = maxQty !== null && formData.quantity !== '' && Number(formData.quantity) > maxQty;
  const isSubmitDisabled = !!sameWarehouse || !!qtyExceedsStock;

  const handleFromWarehouseChange = (warehouseId: string) => {
    // Derive the project from the warehouse and reset dependent selections.
    const wh = warehouses.find((w: any) => w.id === warehouseId);
    setFormData((prev: any) => ({ ...prev, fromWarehouseId: warehouseId, fromProjectId: wh?.projectId ?? '', productName: '', quantity: '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitDisabled) return;
    setSaveError('');
    setSaving(true);
    try {
      const url = transfer ? `/api/stock-transfers/${transfer.id}` : '/api/stock-transfers';
      const method = transfer ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        // The server takes the company from the session and refuses a request that names one.
        body: JSON.stringify({ ...formData, companyId: undefined, productId: undefined }),
      });
      if (response.ok) {
        const saved = await response.json();
        onSave(saved);
      } else {
        const data = await response.json().catch(() => ({}));
        setSaveError(data.error || 'The transfer could not be saved. Please try again.');
      }
    } catch (error) {
      console.error('Failed to save transfer:', error);
      setSaveError('The transfer could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold">{transfer ? 'Edit Transfer' : 'New Stock Transfer'}</h2>
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          {saveError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{saveError}</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">From Project</label>
              <select aria-label="From project"
                value={formData.fromProjectId ?? ''}
                onChange={(e) => setFormData({ ...formData, fromProjectId: e.target.value, fromWarehouseId: '', productName: '', quantity: '' })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Central / all projects</option>
                {projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}{p.code ? ` (${p.code})` : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">To Project</label>
              <select aria-label="To project"
                value={formData.toProjectId ?? ''}
                onChange={(e) => setFormData({ ...formData, toProjectId: e.target.value, toWarehouseId: '' })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Central / all projects</option>
                {projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}{p.code ? ` (${p.code})` : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">From Warehouse</label>
              <select aria-label="From warehouse"
                value={formData.fromWarehouseId}
                onChange={(e) => handleFromWarehouseChange(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                required
              >
                <option value="">Select warehouse...</option>
                {fromWarehouses.map((w: any) => (
                  <option key={w.id} value={w.id}>{w.name}{w.projectId ? '' : ' (shared)'}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">To Warehouse</label>
              <select aria-label="To warehouse"
                value={formData.toWarehouseId}
                onChange={(e) => setFormData({ ...formData, toWarehouseId: e.target.value })}
                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 ${sameWarehouse ? 'border-red-400' : ''}`}
                required
              >
                <option value="">Select warehouse...</option>
                {toWarehouses.map((w: any) => (
                  <option key={w.id} value={w.id}>{w.name}{w.projectId ? '' : ' (shared)'}</option>
                ))}
              </select>
              {sameWarehouse && (
                <p className="mt-1 text-xs text-red-600">Cannot transfer to the same warehouse.</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Product
                {formData.fromWarehouseId && !loadingInventory && availableProducts.length === 0 && (
                  <span className="ml-2 text-xs text-yellow-600 font-normal">No stock available</span>
                )}
              </label>
              <select aria-label="Product name"
                value={formData.productName}
                onChange={(e) => setFormData({ ...formData, productName: e.target.value, unit: products.find((p: any) => p.name === e.target.value)?.unitType ?? '', quantity: '' })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                required
                disabled={loadingInventory || (formData.fromWarehouseId !== '' && availableProducts.length === 0)}
              >
                <option value="">
                  {loadingInventory ? 'Loading...' : 'Select product...'}
                </option>
                {availableProducts.map((p: any) => {
                  const inv = inventory.find((i: any) => i.productId === p.id);
                  const qty = inv?.availableQuantity ?? '';
                  return (
                    <option key={p.id} value={p.name}>
                      {p.name}{qty !== '' ? ` (Stock: ${qty})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Quantity
                {maxQty !== null && (
                  <span className="ml-2 text-xs text-gray-500 font-normal">Available: {maxQty}</span>
                )}
              </label>
              <input
                type="number"
                placeholder="Enter quantity"
                value={formData.quantity}
                onChange={(e) => setFormData({ ...formData, quantity: parseInt(e.target.value) || '' })}
                className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 ${qtyExceedsStock ? 'border-red-400' : ''}`}
                required
                min="1"
                max={maxQty ?? undefined}
              />
              {qtyExceedsStock && (
                <p className="mt-1 text-xs text-red-600">
                  Cannot exceed available stock ({maxQty}).
                </p>
              )}
            </div>
          </div>

          {totalPrice > 0 && (
            <div className="flex items-center justify-between bg-blue-600 rounded-lg px-4 py-3">
              <span className="text-sm font-medium text-white">
                Unit Price: ₹{unitPrice.toFixed(2)} × {formData.quantity}
              </span>
              <span className="text-lg font-bold text-white">
                Total: ₹{totalPrice.toFixed(2)}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Transfer Type</label>
              <select aria-label="Transfer type"
                value={formData.transferType ?? 'INTERNAL'}
                onChange={(e) => setFormData({ ...formData, transferType: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                <option value="INTERNAL">Within project</option>
                <option value="PROJECT_TO_PROJECT">Project to project</option>
                <option value="CENTRAL_TO_PROJECT">Central to project</option>
                <option value="PROJECT_TO_CENTRAL">Project to central</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Transfer Date</label>
              <input type="date" value={String(formData.date ?? new Date().toISOString()).slice(0, 10)}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Expected Receipt Date</label>
              <input type="date" min={String(formData.date ?? new Date().toISOString()).slice(0, 10)}
                value={String(formData.expectedReceiptDate ?? '').slice(0, 10)}
                onChange={(e) => setFormData({ ...formData, expectedReceiptDate: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Unit of Measurement</label>
              <input value={formData.unit ?? 'PCS'} readOnly
                className="w-full px-3 py-2 border rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-600 dark:text-slate-300" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Transfer Reason</label>
              <input value={formData.reason ?? ''} onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                placeholder="e.g. Material shifted to site store"
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Remarks</label>
              <input value={formData.remarks ?? ''} onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>

          <div className="flex space-x-2">
            <button type="submit" disabled={isSubmitDisabled || saving}
              className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2">
              {saving ? <><FiLoader className="w-4 h-4 animate-spin" />Saving...</> : <>{transfer ? 'Update' : 'Create'} Transfer</>}
            </button>
            <button type="button" onClick={onClose} className="flex-1 bg-gray-300 text-gray-700 py-2 rounded-lg hover:bg-gray-400">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
