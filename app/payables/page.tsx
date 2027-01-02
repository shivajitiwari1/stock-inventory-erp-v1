'use client';
import PageLoader from '@/components/PageLoader';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FiPlus, FiSearch, FiX, FiLoader, FiCreditCard, FiCheck, FiPause, FiSlash, FiClock } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface Payable {
  id: string;
  partyName: string;
  partyType: string;
  sourceNo?: string | null;
  projectName?: string | null;
  departmentName?: string | null;
  billDate: string;
  dueDate?: string | null;
  scheduledDate?: string | null;
  billAmount: number | string;
  taxAmount: number | string;
  netPayable: number | string;
  paidAmount: number | string;
  outstanding?: string;
  refundDue?: string;
  paymentStatus?: string;
  approvalStatus?: string;
  aging?: string;
  holdFlag?: number;
  cancelledFlag?: number;
}
interface Payment { id: string; amount: number | string; mode: string; reference?: string; paidOn: string; notes?: string }

const STATUS_STYLES: Record<string, string> = {
  UNPAID: 'bg-gray-100 text-gray-700',
  PARTIALLY_PAID: 'bg-blue-100 text-blue-700',
  PAID: 'bg-green-100 text-green-700',
  OVERDUE: 'bg-red-100 text-red-700',
  ON_HOLD: 'bg-amber-100 text-amber-700',
  CANCELLED: 'bg-gray-200 text-gray-500',
};
const money = (v: number | string | undefined) => `₹${(Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const inputCls = 'w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100';

export default function PayablesPage() {
  const { canDo } = useAuth();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Payable[]>([]);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [payTarget, setPayTarget] = useState<Payable | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Payable | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [lookups, setLookups] = useState<{ projects: { id: string; name: string }[]; departments: { id: string; name: string }[]; terms: { id: string; name: string; days?: number }[] }>({ projects: [], departments: [], terms: [] });

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/payables');
      const data = await res.json().catch(() => null);
      if (!res.ok) { setError((data && data.error) || `Failed to load payables (${res.status})`); return; }
      setRows(Array.isArray(data?.payables) ? data.payables : []);
      setSummary(data?.summary ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    Promise.allSettled([
      fetch('/api/projects/context').then(r => r.ok ? r.json() : {}),
      fetch('/api/masters/departments').then(r => r.ok ? r.json() : []),
      fetch('/api/masters/payment-terms').then(r => r.ok ? r.json() : []),
    ]).then(([proj, dept, terms]) => setLookups({
      projects: proj.status === 'fulfilled' && Array.isArray((proj.value as { projects?: unknown }).projects) ? (proj.value as { projects: { id: string; name: string }[] }).projects : [],
      departments: dept.status === 'fulfilled' && Array.isArray(dept.value) ? dept.value : [],
      terms: terms.status === 'fulfilled' && Array.isArray(terms.value) ? terms.value : [],
    }));
  }, []);

  const filtered = useMemo(() => rows
    .filter(r => !statusFilter || r.paymentStatus === statusFilter)
    .filter(r => [r.partyName, r.sourceNo, r.projectName].some(v => String(v ?? '').toLowerCase().includes(search.toLowerCase()))), [rows, statusFilter, search]);

  const act = async (row: Payable, body: Record<string, unknown>, label: string) => {
    setBusy(row.id + label);
    setError(null);
    try {
      const res = await fetch(`/api/payables/${row.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(null);
    }
  };

  const openHistory = async (row: Payable) => {
    setHistoryTarget(row);
    setPayments([]);
    try {
      const res = await fetch(`/api/payables/${row.id}`);
      const data = await res.json().catch(() => null);
      if (res.ok) setPayments(Array.isArray(data?.payments) ? data.payments : []);
    } catch { /* empty history */ }
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="erp-page-title">Accounts Payable</h1>
          <p className="mt-1 text-gray-600 dark:text-slate-400">Bills, due dates and payment tracking. Approval and payment status stay separate.</p>
        </div>
        {canDo('po', 'add') && (
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={async () => {
              setBusy('reminders');
              try {
                const res = await fetch('/api/payables/reminders/run', { method: 'POST' });
                const data = await res.json().catch(() => null);
                if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
                window.alert(`Payment reminders sent: ${data.created} (checked ${data.checked} open bills)`);
                if (data.created > 0) window.dispatchEvent(new Event('notification-created'));
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Failed to run reminders');
              } finally {
                setBusy(null);
              }
            }} disabled={busy === 'reminders'} className="bg-amber-700 text-white px-4 py-2 rounded-lg hover:bg-amber-800 flex items-center gap-2 disabled:opacity-60">
              {busy === 'reminders' ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiClock className="w-4 h-4" />} Send Due Reminders
            </button>
            <button onClick={() => setShowNew(true)} className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center gap-2">
              <FiPlus className="w-4 h-4" /> New Bill
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
          <span>{error}</span>
          <button aria-label="Dismiss message" onClick={() => setError(null)} className="shrink-0"><FiX className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['Outstanding', summary?.outstanding, 'text-blue-600'], ['Overdue', summary?.overdue, 'text-red-600'], ['Upcoming 7 days', summary?.upcoming7Days, 'text-amber-600'], ['Paid', summary?.paid, 'text-green-600']].map(([label, value, color]) => (
          <div key={String(label)} className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{String(label)}</div>
            <div className={`mt-1 text-lg font-bold ${color}`}>{money(value as string)}</div>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow-md p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <FiSearch className="absolute left-3 top-3 text-gray-400 w-4 h-4" />
          <input type="text" placeholder="Search by party, bill no or project..." value={search} onChange={e => setSearch(e.target.value)} className={`${inputCls} pl-10`} />
        </div>
        <select aria-label="Status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className={`${inputCls} sm:w-56`}>
          <option value="">All payment statuses</option>
          {['UNPAID', 'PARTIALLY_PAID', 'OVERDUE', 'PAID', 'ON_HOLD', 'CANCELLED'].map(s => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}
        </select>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700 text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700">
              <tr>
                {['Bill', 'Project', 'Bill date', 'Due date', 'Net payable', 'Paid', 'Outstanding', 'Status', 'Payment', 'Actions'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
              {filtered.length === 0 && <tr><td colSpan={10} className="px-6 py-10 text-center text-gray-400">No payables found.</td></tr>}
              {filtered.map(r => (
                <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-slate-700">
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900 dark:text-slate-100">{r.partyName}</div>
                    <div className="text-xs text-gray-400">{r.sourceNo || r.id.slice(0, 12)} · {r.approvalStatus}</div>
                  </td>
                  <td className="px-4 py-3 text-gray-500">{r.projectName || '—'}</td>
                  <td className="px-4 py-3 text-gray-500">{r.billDate}</td>
                  <td className="px-4 py-3 text-gray-500">{r.dueDate || '—'}{r.aging && r.aging !== 'CURRENT' ? <span className="ml-1 text-xs text-red-500">({r.aging})</span> : null}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(r.netPayable)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-green-700">{money(r.paidAmount)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">{money(r.outstanding)}{Number(r.refundDue) > 0 && <div className="text-xs font-medium text-amber-700 dark:text-amber-400">Supplier owes {money(r.refundDue)}</div>}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${STATUS_STYLES[r.paymentStatus || 'UNPAID']}`}>{String(r.paymentStatus).replaceAll('_', ' ')}</span></td>
                  <td className="px-4 py-3">
                    {r.paymentStatus === 'PAID' ? <span className="text-xs text-green-600">Settled</span> :
                      r.cancelledFlag ? <span className="text-xs text-gray-400">Cancelled</span> :
                        r.holdFlag ? <span className="text-xs text-amber-600">On hold</span> :
                          r.approvalStatus === 'APPROVED' ? <span className="text-xs text-blue-600">Payable</span> : <span className="text-xs text-gray-400">Awaiting approval</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button onClick={() => openHistory(r)} title="Payment history" className="text-gray-500 hover:text-gray-700"><FiClock className="w-4 h-4" /></button>
                      {canDo('po', 'edit') && r.approvalStatus !== 'APPROVED' && !r.cancelledFlag && (
                        <button onClick={() => act(r, { approvalStatus: 'APPROVED' }, 'approve')} disabled={!!busy} title="Approve" className="text-blue-600 hover:text-blue-800 disabled:opacity-40">
                          {busy === r.id + 'approve' ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiCheck className="w-4 h-4" />}
                        </button>
                      )}
                      {canDo('po', 'edit') && r.paymentStatus !== 'PAID' && r.paymentStatus !== 'CANCELLED' && (
                        <>
                          <button onClick={() => setPayTarget(r)} title="Record payment" className="text-green-600 hover:text-green-800"><FiCreditCard className="w-4 h-4" /></button>
                          <button onClick={() => act(r, { holdFlag: r.holdFlag ? 0 : 1 }, 'hold')} disabled={!!busy} title={r.holdFlag ? 'Release hold' : 'Put on hold'} className="text-amber-600 hover:text-amber-800 disabled:opacity-40">
                            {busy === r.id + 'hold' ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiPause className="w-4 h-4" />}
                          </button>
                          <button onClick={() => act(r, { cancelledFlag: 1 }, 'cancel')} disabled={!!busy} title="Cancel bill" className="text-red-600 hover:text-red-800 disabled:opacity-40">
                            {busy === r.id + 'cancel' ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiSlash className="w-4 h-4" />}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showNew && (
        <NewBillModal lookups={lookups} onClose={() => setShowNew(false)} onSaved={() => { setShowNew(false); load(); }} onError={setError} />
      )}
      {payTarget && (
        <PaymentModal payable={payTarget} onClose={() => setPayTarget(null)} onSaved={() => { setPayTarget(null); load(); }} onError={setError} />
      )}
      {historyTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setHistoryTarget(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-lg p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">Payment history — {historyTarget.partyName}</h2>
              <button aria-label="Close" onClick={() => setHistoryTarget(null)} className="text-gray-400 hover:text-gray-600"><FiX className="w-5 h-5" /></button>
            </div>
            {payments.length === 0 ? <p className="text-sm text-gray-400 py-6 text-center">No payments recorded.</p> : (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase text-gray-500"><th className="py-2">Date</th><th>Mode</th><th>Reference</th><th className="text-right">Amount</th></tr></thead>
                <tbody>
                  {payments.map(p => (
                    <tr key={p.id} className="border-t border-gray-100 dark:border-slate-700">
                      <td className="py-2">{p.paidOn}</td><td>{p.mode}</td><td>{p.reference || '—'}</td>
                      <td className="text-right tabular-nums">{money(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NewBillModal({ lookups, onClose, onSaved, onError }: {
  lookups: { projects: { id: string; name: string }[]; departments: { id: string; name: string }[]; terms: { id: string; name: string; days?: number }[] };
  onClose: () => void; onSaved: () => void; onError: (m: string) => void;
}) {
  const [form, setForm] = useState({ partyName: '', sourceNo: '', billDate: new Date().toISOString().slice(0, 10), billAmount: '', taxAmount: '', retentionAmount: '', advanceRecovery: '', deductions: '', dueDate: '', projectId: '', departmentId: '', paymentTermId: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch('/api/payables', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      onSaved();
    } catch (e2) {
      const m = e2 instanceof Error ? e2.message : 'Failed to save bill';
      setError(m); onError(m);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">New Bill</h2>
          <button aria-label="Close" onClick={onClose} className="text-gray-400 hover:text-gray-600"><FiX className="w-5 h-5" /></button>
        </div>
        {error && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</div>}
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-sm"><span className="mb-1 block font-medium">Party name *</span><input required value={form.partyName} onChange={e => setForm({ ...form, partyName: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Bill / invoice no</span><input value={form.sourceNo} onChange={e => setForm({ ...form, sourceNo: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Bill date *</span><input type="date" required value={form.billDate} onChange={e => setForm({ ...form, billDate: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Due date (optional)</span><input type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Bill amount *</span><input required inputMode="decimal" value={form.billAmount} onChange={e => setForm({ ...form, billAmount: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Tax amount</span><input inputMode="decimal" value={form.taxAmount} onChange={e => setForm({ ...form, taxAmount: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Retention</span><input inputMode="decimal" value={form.retentionAmount} onChange={e => setForm({ ...form, retentionAmount: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Advance recovery</span><input inputMode="decimal" value={form.advanceRecovery} onChange={e => setForm({ ...form, advanceRecovery: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Other deductions</span><input inputMode="decimal" value={form.deductions} onChange={e => setForm({ ...form, deductions: e.target.value })} className={inputCls} /></label>
            <label className="text-sm"><span className="mb-1 block font-medium">Payment terms</span>
              <select value={form.paymentTermId} onChange={e => setForm({ ...form, paymentTermId: e.target.value })} className={inputCls}>
                <option value="">None</option>
                {lookups.terms.map(t => <option key={t.id} value={t.id}>{t.name} ({t.days ?? 0} days)</option>)}
              </select>
            </label>
            <label className="text-sm"><span className="mb-1 block font-medium">Project</span>
              <select value={form.projectId} onChange={e => setForm({ ...form, projectId: e.target.value })} className={inputCls}>
                <option value="">None</option>
                {lookups.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="text-sm"><span className="mb-1 block font-medium">Department</span>
              <select value={form.departmentId} onChange={e => setForm({ ...form, departmentId: e.target.value })} className={inputCls}>
                <option value="">None</option>
                {lookups.departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          </div>
          <label className="text-sm block"><span className="mb-1 block font-medium">Notes</span><textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className={inputCls} /></label>
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60">{saving ? 'Saving…' : 'Create Bill'}</button>
            <button type="button" onClick={onClose} className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2 rounded-lg hover:bg-gray-300">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PaymentModal({ payable, onClose, onSaved, onError }: { payable: Payable; onClose: () => void; onSaved: () => void; onError: (m: string) => void }) {
  const [amount, setAmount] = useState(String(payable.outstanding ?? ''));
  const [mode, setMode] = useState('BANK');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      const res = await fetch(`/api/payables/${payable.id}/payments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount, mode, reference, paidOn }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      onSaved();
    } catch (e2) {
      const m = e2 instanceof Error ? e2.message : 'Payment failed';
      setError(m); onError(m);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">Record payment</h2>
          <button aria-label="Close" onClick={onClose} className="text-gray-400 hover:text-gray-600"><FiX className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-gray-500 mb-3">{payable.partyName} · outstanding {money(payable.outstanding)}</p>
        {error && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</div>}
        <form onSubmit={submit} className="space-y-3">
          <label className="text-sm block"><span className="mb-1 block font-medium">Amount *</span><input required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={inputCls} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm"><span className="mb-1 block font-medium">Mode</span>
              <select value={mode} onChange={e => setMode(e.target.value)} className={inputCls}>
                {['BANK', 'CASH', 'UPI', 'CHEQUE', 'NEFT', 'RTGS'].map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label className="text-sm"><span className="mb-1 block font-medium">Date</span><input type="date" value={paidOn} onChange={e => setPaidOn(e.target.value)} className={inputCls} /></label>
          </div>
          <label className="text-sm block"><span className="mb-1 block font-medium">Reference</span><input value={reference} onChange={e => setReference(e.target.value)} className={inputCls} placeholder="UTR / cheque no" /></label>
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="flex-1 bg-green-600 text-white py-2 rounded-lg hover:bg-green-700 disabled:opacity-60">{saving ? 'Saving…' : 'Record Payment'}</button>
            <button type="button" onClick={onClose} className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2 rounded-lg hover:bg-gray-300">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
