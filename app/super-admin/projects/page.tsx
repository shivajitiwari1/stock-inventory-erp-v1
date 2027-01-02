'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FiAlertTriangle, FiArrowLeft, FiCheckCircle, FiRefreshCw, FiX } from 'react-icons/fi';

interface Company { id: string; name: string; code: string; status: string }
interface Req {
  id: string; referenceNo: string; projectName: string; projectCode: string | null; status: string;
  billingCycle: string | null; currency: string; baseAmount: string; discountAmount: string; taxAmount: string;
  totalPayable: string; paymentStatus: string; paymentReference: string | null; quotationNotes: string | null;
  validUntil: string | null; createdProjectId: string | null; rejectionReason: string | null;
  requestedByName: string | null; createdAt: string;
}
interface Project { id: string; code: string; name: string; status: string; isDefault: number; managerName: string | null }

const TONE: Record<string, string> = {
  REQUESTED: 'erp-pill-warn', UNDER_REVIEW: 'erp-pill-warn', QUOTATION_SENT: 'erp-pill-warn',
  AWAITING_CUSTOMER_ACCEPTANCE: 'erp-pill-warn', AWAITING_PAYMENT: 'erp-pill-warn',
  PAYMENT_VERIFIED: 'erp-pill-good', APPROVED: 'erp-pill-good', PROVISIONING: 'erp-pill-warn',
  ACTIVE: 'erp-pill-good', REJECTED: 'erp-pill-bad', CANCELLED: 'erp-pill-neutral',
};
const money = (v: unknown) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const when = (v: string | null) => (v ? new Date(v.includes('T') ? v : v.replace(' ', 'T') + 'Z').toLocaleDateString('en-IN') : '—');

export default function SuperAdminProjectsPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [requests, setRequests] = useState<Req[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [csrf, setCsrf] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Req | null>(null);
  const [quote, setQuote] = useState({ billingCycle: 'MONTHLY', baseAmount: '', discountAmount: '', taxPercent: '18', validUntil: '', quotationNotes: '' });
  const [paymentRef, setPaymentRef] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    let on = true;
    fetch('/api/platform/project-requests', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (!on) return; setCompanies(d.companies ?? []); setCsrf(d.csrf ?? ''); })
      .catch(() => { if (on) setError('Could not load companies'); })
      .finally(() => { if (on) setLoading(false); });
    return () => { on = false; };
  }, []);

  const loadCompany = async (id: string) => {
    if (!id) { setRequests([]); setProjects([]); return; }
    setError('');
    try {
      const res = await fetch(`/api/platform/project-requests?companyId=${encodeURIComponent(id)}`, { headers: { Accept: 'application/json' } });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || `Load failed (${res.status})`);
      setRequests(d.requests ?? []);
      setProjects(d.projects ?? []);
      if (d.csrf) setCsrf(d.csrf);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load company projects');
    }
  };

  const act = async (requestId: string, action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    setMessage('');
    try {
      const res = await fetch('/api/platform/project-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-erp-csrf': csrf },
        body: JSON.stringify({ companyId, requestId, action, ...extra }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || `Action failed (${res.status})`);
      setMessage(`${action.replace(/-/g, ' ')}: ${d.status ?? 'done'}${d.projectId ? ` · project ${d.projectId}` : ''}`);
      setSelected(null);
      await loadCompany(companyId);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="min-h-screen bg-[#f3f4f6] px-4 py-6 text-gray-900 dark:bg-[#0b1220] dark:text-slate-100 sm:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link href="/super-admin/dashboard" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-500 hover:text-blue-600">
              <FiArrowLeft className="h-3.5 w-3.5" /> Back to Platform Dashboard
            </Link>
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-blue-500">Platform Administration</p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Project Requests</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">Select a company to review its new project requests, send a quotation, verify payment and activate the project.</p>
          </div>
          <button onClick={() => loadCompany(companyId)} disabled={!companyId} className="inline-flex items-center gap-2 self-start rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200">
            <FiRefreshCw /> Refresh
          </button>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-[#0c1627]">
          <label className="block max-w-md text-[13px] font-medium text-gray-600 dark:text-slate-300">
            Company
            <select value={companyId} onChange={(e) => { setCompanyId(e.target.value); setSelected(null); loadCompany(e.target.value); }}
              className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100">
              <option value="">{loading ? 'Loading companies…' : 'Select a company…'}</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </select>
          </label>
        </div>

        {error && <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><FiAlertTriangle /> {error}</div>}
        {message && <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700"><FiCheckCircle /> {message}</div>}

        {companyId && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-[#0c1627]"><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Projects</p><p className="mt-2 text-2xl font-semibold">{projects.length}</p></div>
              <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-[#0c1627]"><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Active</p><p className="mt-2 text-2xl font-semibold">{projects.filter((p) => p.status === 'ACTIVE').length}</p></div>
              <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-[#0c1627]"><p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Project Requests</p><p className="mt-2 text-2xl font-semibold">{requests.length}</p></div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-white/10 dark:bg-[#0c1627]">
              <table className="min-w-full text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-gray-400">
                  <tr>
                    <th className="px-4 py-3 text-left">Reference</th>
                    <th className="px-4 py-3 text-left">Project</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Billing</th>
                    <th className="px-4 py-3 text-center">Quoted Total</th>
                    <th className="px-4 py-3 text-left">Payment</th>
                    <th className="px-4 py-3 text-left">Requested</th>
                    <th className="px-4 py-3 text-left">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  {requests.length === 0 ? <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">No project requests for this company.</td></tr>
                    : requests.map((r) => (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{r.referenceNo}</td>
                        <td className="px-4 py-3"><span className="font-semibold">{r.projectName}</span>{r.projectCode && <span className="block text-[11px] text-gray-400">{r.projectCode}</span>}</td>
                        <td className="px-4 py-3"><span className={`erp-pill ${TONE[r.status] ?? 'erp-pill-neutral'}`}>{r.status.replace(/_/g, ' ')}</span>{r.rejectionReason && <span className="block max-w-48 text-[11px] text-red-500">{r.rejectionReason}</span>}</td>
                        <td className="px-4 py-3 text-gray-500 dark:text-slate-400">{r.billingCycle ? r.billingCycle.replace(/_/g, ' ') : '—'}{r.validUntil && <span className="block text-[11px] text-gray-400">till {when(r.validUntil)}</span>}</td>
                        <td className="px-4 py-3 text-center tabular-nums">{Number(r.totalPayable) > 0 ? money(r.totalPayable) : 'Awaiting quote'}</td>
                        <td className="px-4 py-3"><span className={`erp-pill ${r.paymentStatus === 'VERIFIED' ? 'erp-pill-good' : 'erp-pill-warn'}`}>{r.paymentStatus}</span>{r.paymentReference && <span className="block text-[11px] text-gray-400">{r.paymentReference}</span>}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-gray-500 dark:text-slate-400">{when(r.createdAt)}<span className="block text-[11px] text-gray-400">{r.requestedByName || ''}</span></td>
                        <td className="px-4 py-3">
                          <button onClick={() => { setSelected(r); setQuote({ billingCycle: r.billingCycle || 'MONTHLY', baseAmount: r.baseAmount || '', discountAmount: r.discountAmount || '', taxPercent: '18', validUntil: '', quotationNotes: r.quotationNotes || '' }); setPaymentRef(r.paymentReference || ''); setRejectReason(''); }}
                            className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.06]">
                            Review
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {selected && (
              <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-[#0c1627]">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold">{selected.projectName} · {selected.referenceNo}</h2>
                    <p className="text-xs text-gray-500 dark:text-slate-400">Status {selected.status.replace(/_/g, ' ')} · Requested by {selected.requestedByName || '—'}</p>
                  </div>
                  <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600" aria-label="Close"><FiX /></button>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-2 rounded-xl border border-gray-100 p-3 dark:border-white/5">
                    <p className="text-[12px] font-bold uppercase tracking-wide text-gray-400">Quotation</p>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-gray-600 dark:text-slate-300">Billing cycle
                        <select value={quote.billingCycle} onChange={(e) => setQuote({ ...quote, billingCycle: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100">
                          <option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option><option value="ONE_TIME">One-time</option>
                        </select>
                      </label>
                      <label className="text-xs text-gray-600 dark:text-slate-300">GST %
                        <input type="number" min={0} max={100} value={quote.taxPercent} onChange={(e) => setQuote({ ...quote, taxPercent: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
                      </label>
                      <label className="text-xs text-gray-600 dark:text-slate-300">Base charge (₹)
                        <input type="number" min={0} value={quote.baseAmount} onChange={(e) => setQuote({ ...quote, baseAmount: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
                      </label>
                      <label className="text-xs text-gray-600 dark:text-slate-300">Discount (₹)
                        <input type="number" min={0} value={quote.discountAmount} onChange={(e) => setQuote({ ...quote, discountAmount: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
                      </label>
                      <label className="text-xs text-gray-600 dark:text-slate-300">Valid until
                        <input type="date" value={quote.validUntil} onChange={(e) => setQuote({ ...quote, validUntil: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
                      </label>
                      <label className="col-span-2 text-xs text-gray-600 dark:text-slate-300">Notes
                        <input value={quote.quotationNotes} onChange={(e) => setQuote({ ...quote, quotationNotes: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
                      </label>
                    </div>
                    <button onClick={() => act(selected.id, 'quote', { ...quote, baseAmount: Number(quote.baseAmount) || 0, discountAmount: Number(quote.discountAmount) || 0, taxPercent: Number(quote.taxPercent) || 0 })}
                      disabled={!!busy} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{busy === 'quote' ? 'Saving…' : 'Send quotation'}</button>
                  </div>

                  <div className="space-y-3 rounded-xl border border-gray-100 p-3 dark:border-white/5">
                    <p className="text-[12px] font-bold uppercase tracking-wide text-gray-400">Payment & activation</p>
                    <label className="block text-xs text-gray-600 dark:text-slate-300">Payment reference
                      <input value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => act(selected.id, 'accept-charges')} disabled={!!busy} className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-white/10">Record acceptance</button>
                      <button onClick={() => act(selected.id, 'verify-payment', { paymentReference: paymentRef })} disabled={!!busy || !paymentRef.trim()} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Verify payment</button>
                      <button onClick={() => act(selected.id, 'activate')} disabled={!!busy} className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Activate project</button>
                    </div>
                    <label className="block text-xs text-gray-600 dark:text-slate-300">Rejection reason
                      <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
                    </label>
                    <button onClick={() => act(selected.id, 'reject', { reason: rejectReason })} disabled={!!busy || rejectReason.trim().length < 3} className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Reject request</button>
                  </div>
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-white/10 dark:bg-[#0c1627]">
              <table className="min-w-full text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-gray-400"><tr><th className="px-4 py-3 text-left">Project</th><th className="px-4 py-3 text-left">Code</th><th className="px-4 py-3 text-left">Manager</th><th className="px-4 py-3 text-left">Status</th></tr></thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  {projects.map((p) => (
                    <tr key={p.id}><td className="px-4 py-3 font-semibold">{p.name}{Number(p.isDefault) ? <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] text-blue-700">Included</span> : null}</td><td className="px-4 py-3 text-gray-500 dark:text-slate-400">{p.code}</td><td className="px-4 py-3 text-gray-500 dark:text-slate-400">{p.managerName || '—'}</td><td className="px-4 py-3"><span className={`erp-pill ${p.status === 'ACTIVE' ? 'erp-pill-good' : 'erp-pill-neutral'}`}>{p.status}</span></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
