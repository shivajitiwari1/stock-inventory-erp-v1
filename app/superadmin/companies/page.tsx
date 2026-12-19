'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';

type Any = Record<string, any>;
const PLANS = ['FREE', 'STARTER', 'PRO', 'ENTERPRISE', 'LOCAL ENTERPRISE DEMO'];
const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

export default function SuperAdminCompaniesPage() {
  const searchParams = useSearchParams();
  const statusFilter = searchParams.get('status') || '';
  const [companies, setCompanies] = useState<Any[]>([]);
  const [catalog, setCatalog] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [subForm, setSubForm] = useState<any | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/companies');
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Failed to load companies'); return; }
      setCompanies(data.companies ?? []);
      setCatalog(data.moduleCatalog ?? []);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const act = async (payload: Record<string, unknown>) => {
    setMessage('');
    const res = await fetch('/api/admin/companies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json();
    setMessage(res.ok ? 'Updated successfully.' : (data.error ?? 'Action failed'));
    load();
  };

  const filtered = statusFilter ? companies.filter((c) => c.status === statusFilter) : companies;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">Company Management</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Platform Super Admin only. Manage company lifecycle, plans, modules, and subscriptions. No company transaction data is exposed.</p>
        </div>
        <button onClick={load} className="px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Refresh</button>
      </div>
      {message && <p className="text-sm text-blue-700 dark:text-blue-300">{message}</p>}
      {loading ? <p className="text-gray-400 text-sm">Loading companies…</p> : filtered.map((c) => (
        <div key={c.id} className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-slate-700 flex items-center gap-3 flex-wrap">
            <div className="min-w-0">
              <h2 className="font-bold text-gray-800 dark:text-slate-100 truncate">{c.name} <span className="text-xs font-mono text-gray-400">({c.code})</span></h2>
              <p className="text-xs text-gray-500 dark:text-slate-400">{c.city ?? '—'}{c.gstin ? ` • GSTIN ${c.gstin}` : ''} • {c.userCount} users • DB: {c.dbName || 'shared (legacy)'} • Storage: {c.storageNamespace || 'default'}</p>
            </div>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${c.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : c.status === 'SUSPENDED' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-700'}`}>{c.status}</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-700">{c.plan}</span>
            <div className="ml-auto flex items-center gap-2 flex-wrap">
              {c.status === 'ACTIVE' ? (
                <button onClick={() => act({ companyId: c.id, action: 'suspend' })} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-red-100 text-red-700">Suspend</button>
              ) : (
                <button onClick={() => act({ companyId: c.id, action: 'activate' })} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-green-100 text-green-700">Activate</button>
              )}
              <select value={c.plan} onChange={(e) => act({ companyId: c.id, action: 'set-plan', plan: e.target.value })} className="px-2 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-700 text-gray-700 dark:text-slate-300">
                {PLANS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <button onClick={() => setSubForm({ companyId: c.id, plan: c.plan, price: '', expiresAt: '', notes: '' })} className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Subscription</button>
            </div>
          </div>
          <div className="px-4 py-3 flex flex-wrap gap-2">
            {catalog.map((m) => {
              const enabled = c.modules?.[m] === true;
              return (
                <button key={m} onClick={() => act({ companyId: c.id, action: 'toggle-module', moduleKey: m, enabled: !enabled })}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${enabled ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>
                  {m} {enabled ? 'on' : 'off'}
                </button>
              );
            })}
          </div>
          <div className="px-4 py-3 border-t border-gray-100 dark:border-slate-700 text-xs text-gray-500 dark:text-slate-400 flex flex-wrap gap-4">
            <span>Company ID: {c.id}</span>
            <span>Created: {c.createdAt ? new Date(c.createdAt).toLocaleString() : '—'}</span>
            <span>Subscription: {c.subscription ? `${c.subscription.plan} / ₹${Number(c.subscription.pricePerMonth).toLocaleString('en-IN')}/mo` : 'None'}</span>
          </div>
        </div>
      ))}
      {!loading && filtered.length === 0 && <p className="text-sm text-gray-500">No companies match this filter.</p>}

      {subForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setSubForm(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-bold text-gray-800 dark:text-slate-100">Record Subscription</h2>
            <select value={subForm.plan} onChange={(e) => setSubForm({ ...subForm, plan: e.target.value })} className={`${input} w-full`}>{PLANS.map((p) => <option key={p} value={p}>{p}</option>)}</select>
            <input type="number" min="0" placeholder="Price per month (₹)" value={subForm.price} onChange={(e) => setSubForm({ ...subForm, price: e.target.value })} className={`${input} w-full`} />
            <input type="date" value={subForm.expiresAt} onChange={(e) => setSubForm({ ...subForm, expiresAt: e.target.value })} className={`${input} w-full`} />
            <input placeholder="Notes (payment reference etc.)" value={subForm.notes} onChange={(e) => setSubForm({ ...subForm, notes: e.target.value })} className={`${input} w-full`} />
            <p className="text-[11px] text-gray-400">Manual/local payment record only. No live payment gateway is used.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSubForm(null)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={async () => { await act({ companyId: subForm.companyId, action: 'set-subscription', plan: subForm.plan, pricePerMonth: Number(subForm.price) || 0, expiresAt: subForm.expiresAt || undefined, notes: subForm.notes || undefined }); setSubForm(null); }} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
