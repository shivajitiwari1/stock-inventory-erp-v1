'use client';

import { useCallback, useEffect, useState } from 'react';
import { FiSave, FiRefreshCw, FiCheckCircle, FiXCircle } from 'react-icons/fi';

interface ContentRow { contentKey: string; contentValue: string | null }
interface PlanRow {
  id: string; planKey: string; name: string; tagline: string | null; monthlyPrice: string; annualPrice: string;
  currency: string; gstPercent: string; userLimit: number | null; warehouseLimit: number | null;
  storageLimitMb: number | null; ocrPageLimit: number | null; featuresJson: string | null;
  trialDays: number; isCustom: number; isActive: number;
}
interface RegistrationRow {
  id: string; companyName: string; industry: string | null; adminName: string; email: string;
  mobile: string | null; planKey: string | null; status: string; companyId: string | null; createdAt: string;
}
interface EnquiryRow { id: string; name: string; email: string; subject?: string | null; message?: string | null; company?: string | null; mobile?: string | null; status: string; createdAt: string }
interface TicketRow { id: string; subject: string; priority: string; status: string; createdByName: string | null; companyName: string | null; createdAt: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const TABS = ['Content', 'Plans', 'Registrations', 'Demo Requests', 'Contact Messages', 'Support Tickets'] as const;

export default function AdminWebsitePage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Content');
  const [content, setContent] = useState<ContentRow[]>([]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [demos, setDemos] = useState<EnquiryRow[]>([]);
  const [contacts, setContacts] = useState<EnquiryRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/website');
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Failed to load'); return; }
      setContent(data.content ?? []);
      setPlans(data.plans ?? []);
      setRegistrations(data.registrations ?? []);
      setDemos(data.demoRequests ?? []);
      setContacts(data.contactMessages ?? []);
      setTickets(data.tickets ?? []);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const post = async (payload: Record<string, unknown>) => {
    setMessage('');
    const res = await fetch('/api/admin/website', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await res.json();
    setMessage(res.ok ? 'Saved' : (data.error ?? 'Action failed'));
    if (res.ok) load();
    return res.ok;
  };

  const setContentValue = (key: string, value: string) =>
    setContent(content.map((c) => (c.contentKey === key ? { ...c, contentValue: value } : c)));
  const setPlanField = (planKey: string, patch: Partial<PlanRow>) =>
    setPlans(plans.map((p) => (p.planKey === planKey ? { ...p, ...patch } : p)));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Website Management</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Landing content, plans, registrations, enquiries and tickets</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">
          <FiRefreshCw /> Refresh
        </button>
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-3 py-1.5 text-sm rounded-lg font-medium ${tab === t ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300'}`}>
            {t}
          </button>
        ))}
      </div>

      {loading ? <p className="text-sm text-gray-400">Loading…</p> : (
        <>
          {tab === 'Content' && (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 space-y-3">
              <p className="text-xs text-gray-400">Structured text/JSON only - HTML and JavaScript are never rendered from these values.</p>
              {content.map((c) => (
                <div key={c.contentKey} className="grid md:grid-cols-[220px_1fr_auto] gap-2 items-start">
                  <span className="text-xs font-mono text-gray-500 dark:text-slate-400 pt-2 truncate">{c.contentKey}</span>
                  {String(c.contentValue ?? '').length > 120 || c.contentKey === 'faqs' ? (
                    <textarea rows={3} value={c.contentValue ?? ''} onChange={(e) => setContentValue(c.contentKey, e.target.value)} className={`${input} font-mono text-xs`} />
                  ) : (
                    <input value={c.contentValue ?? ''} onChange={(e) => setContentValue(c.contentKey, e.target.value)} className={input} />
                  )}
                  <button onClick={() => post({ action: 'save-content', key: c.contentKey, value: c.contentValue ?? '' })}
                    className="p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700 rounded-lg"><FiSave /></button>
                </div>
              ))}
            </div>
          )}

          {tab === 'Plans' && (
            <div className="space-y-3">
              {plans.map((p) => (
                <div key={p.id} className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-gray-800 dark:text-slate-100">{p.name}</h2>
                    <span className="text-xs font-mono text-gray-400">{p.planKey}</span>
                    {p.isCustom ? <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700">CUSTOM</span> : null}
                  </div>
                  <div className="grid sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">Name</span><input value={p.name} onChange={(e) => setPlanField(p.planKey, { name: e.target.value })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">Monthly price</span><input type="number" min="0" value={p.monthlyPrice} onChange={(e) => setPlanField(p.planKey, { monthlyPrice: e.target.value })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">Annual price</span><input type="number" min="0" value={p.annualPrice} onChange={(e) => setPlanField(p.planKey, { annualPrice: e.target.value })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">Currency</span><input value={p.currency} onChange={(e) => setPlanField(p.planKey, { currency: e.target.value })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">GST %</span><input type="number" min="0" value={p.gstPercent} onChange={(e) => setPlanField(p.planKey, { gstPercent: e.target.value })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">User limit</span><input type="number" min="0" value={p.userLimit ?? ''} onChange={(e) => setPlanField(p.planKey, { userLimit: e.target.value === '' ? null : Number(e.target.value) })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">Warehouse limit</span><input type="number" min="0" value={p.warehouseLimit ?? ''} onChange={(e) => setPlanField(p.planKey, { warehouseLimit: e.target.value === '' ? null : Number(e.target.value) })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">Storage MB</span><input type="number" min="0" value={p.storageLimitMb ?? ''} onChange={(e) => setPlanField(p.planKey, { storageLimitMb: e.target.value === '' ? null : Number(e.target.value) })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">OCR pages / mo</span><input type="number" min="0" value={p.ocrPageLimit ?? ''} onChange={(e) => setPlanField(p.planKey, { ocrPageLimit: e.target.value === '' ? null : Number(e.target.value) })} className={`${input} w-full`} /></label>
                    <label className="block"><span className="text-[10px] uppercase text-gray-400">Trial days</span><input type="number" min="0" value={p.trialDays} onChange={(e) => setPlanField(p.planKey, { trialDays: Number(e.target.value) })} className={`${input} w-full`} /></label>
                  </div>
                  <label className="block">
                    <span className="text-[10px] uppercase text-gray-400">Features (one per line)</span>
                    <textarea rows={4} className={`${input} w-full`}
                      value={((): string => { try { return (JSON.parse(p.featuresJson ?? '[]') as string[]).join('\n'); } catch { return ''; } })()}
                      onChange={(e) => setPlanField(p.planKey, { featuresJson: JSON.stringify(e.target.value.split('\n').map((s) => s.trim()).filter(Boolean)) })} />
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-slate-300"><input type="checkbox" checked={!!p.isCustom} onChange={(e) => setPlanField(p.planKey, { isCustom: e.target.checked ? 1 : 0 })} /> Custom pricing</label>
                    <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-slate-300"><input type="checkbox" checked={!!p.isActive} onChange={(e) => setPlanField(p.planKey, { isActive: e.target.checked ? 1 : 0 })} /> Active</label>
                    <button onClick={() => post({
                      action: 'save-plan', planKey: p.planKey, name: p.name, tagline: p.tagline,
                      monthlyPrice: Number(p.monthlyPrice), annualPrice: Number(p.annualPrice), currency: p.currency,
                      gstPercent: Number(p.gstPercent), userLimit: p.userLimit, warehouseLimit: p.warehouseLimit,
                      storageLimitMb: p.storageLimitMb, ocrPageLimit: p.ocrPageLimit,
                      features: (() => { try { return JSON.parse(p.featuresJson ?? '[]'); } catch { return []; } })(),
                      trialDays: p.trialDays, isCustom: !!p.isCustom, isActive: !!p.isActive,
                    })} className="ml-auto px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg">Save plan</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'Registrations' && (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="px-4 py-2.5">Company</th><th className="px-4 py-2.5">Admin</th><th className="px-4 py-2.5">Email</th><th className="px-4 py-2.5">Plan</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-center">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {registrations.length === 0 ? <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No registration requests yet</td></tr>
                    : registrations.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.companyName}<span className="block text-[11px] text-gray-400">{r.industry ?? '—'}</span></td>
                        <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.adminName}</td>
                        <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.email}</td>
                        <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.planKey ?? 'FREE'}</td>
                        <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300">{r.status}</span></td>
                        <td className="px-4 py-2.5 text-center">
                          {r.status === 'PENDING' && (
                            <span className="inline-flex gap-3">
                              <button onClick={() => post({ action: 'approve-registration', registrationId: r.id })} className="text-green-600 hover:text-green-800" title="Provision company" aria-label="Provision company"><FiCheckCircle className="w-4 h-4" /></button>
                              <button onClick={() => post({ action: 'reject-registration', registrationId: r.id })} className="text-red-500 hover:text-red-700" title="Reject registration" aria-label="Reject registration"><FiXCircle className="w-4 h-4" /></button>
                            </span>
                          )}
                          {r.companyId && <span className="text-[11px] font-mono text-gray-400">{r.companyId}</span>}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'Demo Requests' && (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 divide-y divide-gray-100 dark:divide-slate-700">
              {demos.length === 0 ? <p className="p-6 text-sm text-gray-400">No demo requests yet</p> : demos.map((d) => (
                <div key={d.id} className="p-4 flex items-start gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-800 dark:text-slate-200">{d.name} {d.company ? `· ${d.company}` : ''}</p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">{d.email}{d.mobile ? ` · ${d.mobile}` : ''}</p>
                    {d.message && <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">{d.message}</p>}
                  </div>
                  <div className="ml-auto flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-semibold text-gray-400">{d.status}</span>
                    {d.status === 'NEW' && <button onClick={() => post({ action: 'resolve-demo', id: d.id })} className="text-xs font-semibold text-green-600 hover:underline">Resolve</button>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'Contact Messages' && (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 divide-y divide-gray-100 dark:divide-slate-700">
              {contacts.length === 0 ? <p className="p-6 text-sm text-gray-400">No contact messages yet</p> : contacts.map((m) => (
                <div key={m.id} className="p-4 flex items-start gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-800 dark:text-slate-200">{m.name} · {m.email}</p>
                    {m.subject && <p className="text-xs font-semibold text-gray-500 dark:text-slate-400">{m.subject}</p>}
                    <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">{m.message}</p>
                  </div>
                  <div className="ml-auto flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-semibold text-gray-400">{m.status}</span>
                    {m.status === 'NEW' && <button onClick={() => post({ action: 'resolve-contact', id: m.id })} className="text-xs font-semibold text-green-600 hover:underline">Resolve</button>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'Support Tickets' && (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="px-4 py-2.5">Subject</th><th className="px-4 py-2.5">Company</th><th className="px-4 py-2.5">Raised by</th><th className="px-4 py-2.5">Priority</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5 text-center">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {tickets.length === 0 ? <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No support tickets yet</td></tr>
                    : tickets.map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2.5 text-gray-800 dark:text-slate-200">{t.subject}</td>
                        <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{t.companyName ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{t.createdByName ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{t.priority}</td>
                        <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300">{t.status}</span></td>
                        <td className="px-4 py-2.5 text-center">
                          {t.status !== 'CLOSED' && <button onClick={() => post({ action: 'close-ticket', id: t.id })} className="text-green-600 hover:text-green-800" title="Close ticket" aria-label="Close ticket"><FiCheckCircle className="w-4 h-4" /></button>}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
