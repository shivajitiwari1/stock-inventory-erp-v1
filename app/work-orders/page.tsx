'use client';
import DateInput from '@/components/ui/DateInput';
import PageLoader from '@/components/PageLoader';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FiPlus, FiX, FiLoader, FiCheck, FiClipboard, FiFileText, FiSlash } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface Wo { id: string; woNo: string; woDate: string; contractorName: string; projectName?: string; boqTotal: number | string; billedAmount?: number; status: string; retentionPercent?: number | string }
interface WoItem { id: string; description: string; uom?: string; quantity: number | string; rate: number | string; amount: number | string; measuredQuantity?: string; billedQuantity?: string }
interface Bill { id: string; billNo: string; billDate: string; contractorName: string; woNo?: string; grossAmount: number | string; retentionAmount: number | string; taxAmount: number | string; netPayable: number | string; status: string; payableId?: string }

const inputCls = 'w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100';
const money = (v: number | string | undefined) => `₹${(Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const STATUS_PILL: Record<string, string> = { DRAFT: 'bg-gray-100 text-gray-700', APPROVED: 'bg-green-100 text-green-700', IN_PROGRESS: 'bg-blue-100 text-blue-700', COMPLETED: 'bg-emerald-100 text-emerald-700', CANCELLED: 'bg-gray-200 text-gray-500', SUBMITTED: 'bg-amber-100 text-amber-700', REJECTED: 'bg-red-100 text-red-700' };

export default function WorkOrdersPage() {
  const { canDo } = useAuth();
  const [tab, setTab] = useState<'orders' | 'bills'>('orders');
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Wo[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [contractors, setContractors] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [measureTarget, setMeasureTarget] = useState<Wo | null>(null);
  const [billTarget, setBillTarget] = useState<Wo | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, b] = await Promise.all([fetch('/api/work-orders'), fetch('/api/contractor-bills')]);
      const [od, bd] = await Promise.all([o.json().catch(() => []), b.json().catch(() => [])]);
      if (!o.ok) { setError((od && od.error) || `Failed to load work orders (${o.status})`); }
      else setOrders(Array.isArray(od) ? od : []);
      if (b.ok) setBills(Array.isArray(bd) ? bd : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    fetch('/api/contractors').then(r => r.ok ? r.json() : []).then(d => setContractors(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  const act = async (wo: Wo, action: string) => {
    setBusy(wo.id + action);
    setError(null);
    try {
      const res = await fetch(`/api/work-orders/${wo.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(null);
    }
  };

  const billAct = async (bill: Bill, action: string) => {
    setBusy(bill.id + action);
    setError(null);
    try {
      const res = await fetch(`/api/contractor-bills/${bill.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(null);
    }
  };

  const totals = useMemo(() => ({
    committed: orders.filter(o => o.status !== 'CANCELLED').reduce((s, o) => s + Number(o.boqTotal || 0), 0),
    billed: orders.reduce((s, o) => s + Number(o.billedAmount || 0), 0),
  }), [orders]);

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="erp-page-title">Work Orders & Contractor Bills</h1>
          <p className="mt-1 text-gray-600 dark:text-slate-400">BOQ-based work orders, measurements and RA bills. Service billing is separate from material stock posting.</p>
        </div>
        {tab === 'orders' && canDo('po', 'add') && (
          <button onClick={() => setShowNew(true)} className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center gap-2 shrink-0">
            <FiPlus className="w-4 h-4" /> New Work Order
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
          <span>{error}</span>
          <button aria-label="Dismiss message" onClick={() => setError(null)} className="shrink-0"><FiX className="w-4 h-4" /></button>
        </div>
      )}

      <div className="flex gap-2">
        <button onClick={() => setTab('orders')} className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'orders' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-300 border border-gray-200 dark:border-slate-700'}`}>Work Orders ({orders.length})</button>
        <button onClick={() => setTab('bills')} className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'bills' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-300 border border-gray-200 dark:border-slate-700'}`}>Contractor Bills ({bills.length})</button>
      </div>

      {tab === 'orders' ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 p-4"><div className="text-xs font-semibold uppercase text-gray-500">Committed (BOQ)</div><div className="mt-1 text-lg font-bold text-blue-600">{money(totals.committed)}</div></div>
            <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 p-4"><div className="text-xs font-semibold uppercase text-gray-500">Billed (RA)</div><div className="mt-1 text-lg font-bold text-amber-600">{money(totals.billed)}</div></div>
            <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 p-4"><div className="text-xs font-semibold uppercase text-gray-500">Unbilled balance</div><div className="mt-1 text-lg font-bold text-green-600">{money(Math.max(totals.committed - totals.billed, 0))}</div></div>
            <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 p-4"><div className="text-xs font-semibold uppercase text-gray-500">Open orders</div><div className="mt-1 text-lg font-bold text-gray-900 dark:text-slate-100">{orders.filter(o => ['APPROVED', 'IN_PROGRESS'].includes(o.status)).length}</div></div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700 text-sm">
                <thead className="bg-gray-50 dark:bg-slate-700">
                  <tr>{['WO No', 'Date', 'Contractor', 'Project', 'BOQ total', 'Billed', 'Status', 'Actions'].map(h => <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                  {orders.length === 0 && <tr><td colSpan={8} className="px-6 py-10 text-center text-gray-400">No work orders yet.</td></tr>}
                  {orders.map(o => (
                    <tr key={o.id} className="hover:bg-gray-50 dark:hover:bg-slate-700">
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-slate-100">{o.woNo}</td>
                      <td className="px-4 py-3 text-gray-500">{o.woDate}</td>
                      <td className="px-4 py-3 text-gray-500">{o.contractorName}</td>
                      <td className="px-4 py-3 text-gray-500">{o.projectName || '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(o.boqTotal)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700">{money(o.billedAmount)}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${STATUS_PILL[o.status] || 'bg-gray-100 text-gray-700'}`}>{o.status}</span></td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {o.status === 'DRAFT' && canDo('po', 'edit') && (
                            <button onClick={() => act(o, 'approve')} disabled={!!busy} title="Approve" className="text-blue-600 hover:text-blue-800 disabled:opacity-40">{busy === o.id + 'approve' ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiCheck className="w-4 h-4" />}</button>
                          )}
                          {['APPROVED', 'IN_PROGRESS'].includes(o.status) && canDo('po', 'edit') && (
                            <>
                              <button onClick={() => setMeasureTarget(o)} title="Enter measurement" className="text-indigo-600 hover:text-indigo-800"><FiClipboard className="w-4 h-4" /></button>
                              <button onClick={() => setBillTarget(o)} title="Generate RA bill" className="text-amber-600 hover:text-amber-800"><FiFileText className="w-4 h-4" /></button>
                            </>
                          )}
                          {['DRAFT', 'APPROVED', 'IN_PROGRESS'].includes(o.status) && canDo('po', 'edit') && (
                            <button onClick={() => act(o, 'cancel')} disabled={!!busy} title="Cancel" className="text-red-600 hover:text-red-800 disabled:opacity-40">{busy === o.id + 'cancel' ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiSlash className="w-4 h-4" />}</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700 text-sm">
              <thead className="bg-gray-50 dark:bg-slate-700">
                <tr>{['Bill No', 'Date', 'WO', 'Contractor', 'Gross', 'Retention', 'Tax', 'Net payable', 'Status', 'Actions'].map(h => <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {bills.length === 0 && <tr><td colSpan={10} className="px-6 py-10 text-center text-gray-400">No contractor bills yet.</td></tr>}
                {bills.map(b => (
                  <tr key={b.id} className="hover:bg-gray-50 dark:hover:bg-slate-700">
                    <td className="px-4 py-3 font-medium text-gray-900 dark:text-slate-100">{b.billNo}</td>
                    <td className="px-4 py-3 text-gray-500">{b.billDate}</td>
                    <td className="px-4 py-3 text-gray-500">{b.woNo || '—'}</td>
                    <td className="px-4 py-3 text-gray-500">{b.contractorName}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(b.grossAmount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-red-600">{money(b.retentionAmount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(b.taxAmount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">{money(b.netPayable)}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${STATUS_PILL[b.status] || ''}`}>{b.status}</span></td>
                    <td className="px-4 py-3">
                      {b.status === 'SUBMITTED' && canDo('po', 'edit') && (
                        <div className="flex items-center gap-2">
                          <button onClick={() => billAct(b, 'approve')} disabled={!!busy} title="Approve (creates payable)" className="text-green-600 hover:text-green-800 disabled:opacity-40">{busy === b.id + 'approve' ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiCheck className="w-4 h-4" />}</button>
                          <button onClick={() => billAct(b, 'reject')} disabled={!!busy} title="Reject (releases measurements)" className="text-red-600 hover:text-red-800 disabled:opacity-40"><FiSlash className="w-4 h-4" /></button>
                        </div>
                      )}
                      {b.payableId && <span className="text-xs text-green-600">Payable created</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showNew && <NewWoModal contractors={contractors} onClose={() => setShowNew(false)} onSaved={() => { setShowNew(false); load(); }} />}
      {measureTarget && <MeasureModal wo={measureTarget} onClose={() => setMeasureTarget(null)} onSaved={() => { setMeasureTarget(null); load(); }} />}
      {billTarget && <GenerateBillModal wo={billTarget} onClose={() => setBillTarget(null)} onSaved={() => { setBillTarget(null); setTab('bills'); load(); }} />}
    </div>
  );
}

function NewWoModal({ contractors, onClose, onSaved }: { contractors: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ woNo: '', woDate: new Date().toISOString().slice(0, 10), contractorId: '', retentionPercent: '0', description: '' });
  const [items, setItems] = useState([{ description: '', uom: '', quantity: '', rate: '' }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch('/api/work-orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, items: items.filter(i => i.description.trim()) }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      onSaved();
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'Failed to save work order');
    } finally {
      setSaving(false);
    }
  };
  const setItem = (i: number, patch: Partial<typeof items[number]>) => setItems(items.map((it, idx) => idx === i ? { ...it, ...patch } : it));

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-3xl p-6 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">New Work Order</h2>
          <button aria-label="Close" onClick={onClose} className="text-gray-400 hover:text-gray-600"><FiX className="w-5 h-5" /></button>
        </div>
        {error && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</div>}
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-sm"><span className="mb-1 block font-medium">WO No *</span><input required value={form.woNo} onChange={e => setForm({ ...form, woNo: e.target.value })} className={inputCls} /></label>
            <div className="text-sm"><label htmlFor="wo-date" className="mb-1 block font-medium">Date *</label><DateInput id="wo-date" required value={form.woDate} onValueChange={iso => setForm({ ...form, woDate: iso })} className={inputCls} aria-label="Date" /></div>
            <label className="text-sm"><span className="mb-1 block font-medium">Retention %</span><input inputMode="decimal" value={form.retentionPercent} onChange={e => setForm({ ...form, retentionPercent: e.target.value })} className={inputCls} /></label>
          </div>
          <label className="text-sm block"><span className="mb-1 block font-medium">Contractor *</span>
            <select required value={form.contractorId} onChange={e => setForm({ ...form, contractorId: e.target.value })} className={inputCls}>
              <option value="">Select contractor</option>
              {contractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <div>
            <div className="flex items-center justify-between mb-2"><span className="text-sm font-semibold text-gray-700 dark:text-slate-300">BOQ / Service items</span>
              <button type="button" onClick={() => setItems([...items, { description: '', uom: '', quantity: '', rate: '' }])} className="text-sm text-blue-600 hover:underline">+ Add line</button>
            </div>
            {items.map((it, i) => (
              <div key={i} className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-2">
                <input placeholder="Description *" value={it.description} onChange={e => setItem(i, { description: e.target.value })} className={`${inputCls} sm:col-span-2`} />
                <input placeholder="UOM" value={it.uom} onChange={e => setItem(i, { uom: e.target.value })} className={inputCls} />
                <input placeholder="Qty" inputMode="decimal" value={it.quantity} onChange={e => setItem(i, { quantity: e.target.value })} className={inputCls} />
                <input placeholder="Rate" inputMode="decimal" value={it.rate} onChange={e => setItem(i, { rate: e.target.value })} className={inputCls} />
              </div>
            ))}
          </div>
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60">{saving ? 'Saving…' : 'Create Work Order'}</button>
            <button type="button" onClick={onClose} className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2 rounded-lg hover:bg-gray-300">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function MeasureModal({ wo, onClose, onSaved }: { wo: Wo; onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<WoItem[]>([]);
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/work-orders/${wo.id}`).then(r => r.ok ? r.json() : null).then(d => setItems(Array.isArray(d?.items) ? d.items : [])).catch(() => {});
  }, [wo.id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch(`/api/work-orders/${wo.id}/measurements`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ woItemId: itemId, measuredQuantity: qty, measuredOn: date }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      onSaved();
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'Failed to save measurement');
    } finally {
      setSaving(false);
    }
  };
  const selected = items.find(i => i.id === itemId);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-lg p-6" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">Measurement — {wo.woNo}</h2>
          <button aria-label="Close" onClick={onClose} className="text-gray-400 hover:text-gray-600"><FiX className="w-5 h-5" /></button>
        </div>
        {error && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</div>}
        <form onSubmit={submit} className="space-y-3">
          <label className="text-sm block"><span className="mb-1 block font-medium">BOQ item *</span>
            <select required value={itemId} onChange={e => setItemId(e.target.value)} className={inputCls}>
              <option value="">Select item</option>
              {items.map(i => {
                const remaining = Number(i.quantity) - Number(i.measuredQuantity ?? 0);
                return <option key={i.id} value={i.id}>{i.description} ({i.uom || 'no UOM'}) · remaining {remaining.toFixed(2)}</option>;
              })}
            </select>
          </label>
          {selected && <p className="text-xs text-gray-500">BOQ {selected.quantity} · already measured {selected.measuredQuantity ?? '0'} · billed {selected.billedQuantity ?? '0'}</p>}
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm"><span className="mb-1 block font-medium">Measured qty *</span><input required inputMode="decimal" value={qty} onChange={e => setQty(e.target.value)} className={inputCls} /></label>
            <div className="text-sm"><label htmlFor="measurement-date" className="mb-1 block font-medium">Date</label><DateInput id="measurement-date" value={date} onValueChange={setDate} className={inputCls} aria-label="Measurement date" /></div>
          </div>
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="flex-1 bg-indigo-600 text-white py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-60">{saving ? 'Saving…' : 'Save Measurement'}</button>
            <button type="button" onClick={onClose} className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2 rounded-lg hover:bg-gray-300">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function GenerateBillModal({ wo, onClose, onSaved }: { wo: Wo; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ billNo: '', billDate: new Date().toISOString().slice(0, 10), retentionPercent: String(wo.retentionPercent ?? 0), advanceRecovery: '', taxAmount: '', deductions: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch('/api/contractor-bills', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, woId: wo.id }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      onSaved();
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'Failed to generate bill');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-lg p-6" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">Generate RA Bill — {wo.woNo}</h2>
          <button aria-label="Close" onClick={onClose} className="text-gray-400 hover:text-gray-600"><FiX className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-gray-500 mb-3">Uses verified, unbilled measurements. Approval creates an Accounts Payable entry.</p>
        {error && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</div>}
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm"><span className="mb-1 block font-medium">Bill No (auto if empty)</span><input value={form.billNo} onChange={e => setForm({ ...form, billNo: e.target.value })} className={inputCls} /></label>
            <div className="text-sm"><label htmlFor="ra-bill-date" className="mb-1 block font-medium">Bill date</label><DateInput id="ra-bill-date" value={form.billDate} onValueChange={iso => setForm({ ...form, billDate: iso })} className={inputCls} aria-label="Bill date" /></div>
            <label className="text-sm"><span className="mb-1 block font-medium">Retention %</span><input inputMode="decimal" value={form.retentionPercent} onChange={e => setForm({ ...form, retentionPercent: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Advance recovery</span><input inputMode="decimal" value={form.advanceRecovery} onChange={e => setForm({ ...form, advanceRecovery: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">GST amount</span><input inputMode="decimal" value={form.taxAmount} onChange={e => setForm({ ...form, taxAmount: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Other deductions</span><input inputMode="decimal" value={form.deductions} onChange={e => setForm({ ...form, deductions: e.target.value })} className={inputCls} /></label>
          </div>
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="flex-1 bg-amber-600 text-white py-2 rounded-lg hover:bg-amber-700 disabled:opacity-60">{saving ? 'Generating…' : 'Generate Bill'}</button>
            <button type="button" onClick={onClose} className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2 rounded-lg hover:bg-gray-300">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
