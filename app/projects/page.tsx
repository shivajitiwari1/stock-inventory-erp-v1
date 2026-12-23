'use client';

import { useCallback, useEffect, useState } from 'react';
import { FiAlertTriangle, FiBriefcase, FiCheckCircle, FiClock, FiPlus, FiRefreshCw, FiX } from 'react-icons/fi';

interface Project {
  id: string; code: string; name: string; status: string; isDefault: number;
  projectType: string | null; managerName: string | null; startDate: string | null; endDate: string | null; suspendedAt: string | null;
}
interface Limits { included: number; authorized: number; purchased: number; active: number; pendingRequests: number; canCreateDirectly: boolean }
interface ProjectRequest {
  id: string; referenceNo: string; projectName: string; projectCode: string | null; projectType: string | null;
  location: string | null; status: string; billingCycle: string | null; currency: string;
  baseAmount: string; discountAmount: string; taxAmount: string; totalPayable: string;
  paymentStatus: string; quotationNotes: string | null; validUntil: string | null;
  createdProjectId: string | null; rejectionReason: string | null; requestedByName: string | null; createdAt: string;
}
interface Pricing { currency: string; monthly: number | null; annual: number | null; oneTime: number | null; taxPercent: number }

const STATUS_TONE: Record<string, string> = {
  REQUESTED: 'erp-pill-warn', UNDER_REVIEW: 'erp-pill-warn', QUOTATION_SENT: 'erp-pill-warn',
  AWAITING_CUSTOMER_ACCEPTANCE: 'erp-pill-warn', AWAITING_PAYMENT: 'erp-pill-warn',
  PAYMENT_VERIFIED: 'erp-pill-good', APPROVED: 'erp-pill-good', PROVISIONING: 'erp-pill-warn',
  ACTIVE: 'erp-pill-good', REJECTED: 'erp-pill-bad', CANCELLED: 'erp-pill-neutral',
  SUSPENDED: 'erp-pill-bad', EXPIRED: 'erp-pill-bad',
};
const money = (v: unknown, currency = 'INR') => `${currency === 'INR' ? '₹' : currency + ' '}${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const when = (v: string | null) => (v ? new Date(v.includes('T') ? v : v.replace(' ', 'T') + 'Z').toLocaleDateString('en-IN') : '—');

const emptyForm = {
  projectName: '', projectCode: '', projectType: '', location: '', address: '',
  expectedStart: '', expectedEnd: '', managerName: '', requiredWarehouses: '1', reason: '', remarks: '',
};

export default function MyProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [requests, setRequests] = useState<ProjectRequest[]>([]);
  const [pricing, setPricing] = useState<Pricing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [showRequest, setShowRequest] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ctxRes, reqRes] = await Promise.all([
        fetch('/api/projects/context', { headers: { Accept: 'application/json' } }),
        fetch('/api/projects/requests', { headers: { Accept: 'application/json' } }),
      ]);
      if (!ctxRes.ok) throw new Error('Could not load projects (' + ctxRes.status + ')');
      const ctx = await ctxRes.json();
      setProjects(ctx.projects ?? []);
      setLimits(ctx.limits ?? null);
      if (reqRes.ok) {
        const req = await reqRes.json();
        setRequests(req.requests ?? []);
        setPricing(req.pricing ?? null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load projects');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const submitRequest = async () => {
    const errs: Record<string, string> = {};
    if (form.projectName.trim().length < 2) errs.projectName = 'Project name is required.';
    if (form.reason.trim().length < 5) errs.reason = 'Explain why the additional project is needed.';
    if (form.expectedStart && form.expectedEnd && form.expectedEnd < form.expectedStart) errs.expectedEnd = 'End date cannot be before the start date.';
    setFormErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/projects/requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, requiredWarehouses: Number(form.requiredWarehouses) || 1 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setMessage(`Request ${data.referenceNo} submitted for review.`);
      setShowRequest(false);
      setForm(emptyForm);
      setFormErrors({});
      load();
    } catch (e) {
      setFormErrors({ submit: e instanceof Error ? e.message : 'Request failed' });
    } finally {
      setSaving(false);
    }
  };

  const acceptCharges = async (id: string) => {
    if (!window.confirm('Accept the quoted charges? Payment becomes due after acceptance.')) return;
    setSaving(true);
    try {
      const res = await fetch('/api/projects/requests', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'accept-charges' }),
      });
      const d = await res.json().catch(() => ({}));
      setMessage(res.ok ? 'Charges accepted - payment is now due.' : (d.error ?? 'Could not accept charges'));
      load();
    } finally {
      setSaving(false);
    }
  };

  const activeProjects = projects.filter((p) => p.status === 'ACTIVE').length;
  const inactiveProjects = projects.length - activeProjects;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiBriefcase className="h-3.5 w-3.5" /> Company Administration</p>
          <h1 className="erp-page-title">My Projects</h1>
          <p className="erp-page-sub">Your subscription includes one project. Additional projects are requested here and activated by the service administrator after pricing and payment verification.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="erp-chip" style={{ cursor: 'pointer' }}><FiRefreshCw className={loading ? 'animate-spin' : ''} /> Refresh</button>
          <button onClick={() => { setShowRequest(true); setFormErrors({}); }} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
            <FiPlus /> Request New Project
          </button>
        </div>
      </div>

      {message && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-300"><FiCheckCircle /> {message}</div>}
      {error && <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-300"><FiAlertTriangle /> {error}</div>}

      <div className="erp-kpi-grid cols-4">
        <div className="erp-kpi erp-kpi-blue"><div className="erp-kpi-copy"><p className="erp-kpi-label">Included Project Limit</p><p className="erp-kpi-value">{limits?.included ?? 1}</p><p className="erp-kpi-sub">In your subscription</p></div></div>
        <div className="erp-kpi erp-kpi-violet"><div className="erp-kpi-copy"><p className="erp-kpi-label">Purchased Additional Projects</p><p className="erp-kpi-value">{limits?.purchased ?? 0}</p><p className="erp-kpi-sub">{limits?.authorized ?? 1} total authorized</p></div></div>
        <div className="erp-kpi erp-kpi-green"><div className="erp-kpi-copy"><p className="erp-kpi-label">Active Projects</p><p className="erp-kpi-value">{activeProjects}</p><p className="erp-kpi-sub">{inactiveProjects} inactive</p></div></div>
        <div className="erp-kpi erp-kpi-amber"><div className="erp-kpi-copy"><p className="erp-kpi-label">Pending Project Requests</p><p className="erp-kpi-value">{limits?.pendingRequests ?? requests.filter((r) => !['ACTIVE', 'REJECTED', 'CANCELLED'].includes(r.status)).length}</p><p className="erp-kpi-sub">Awaiting review or payment</p></div></div>
      </div>

      <div className="erp-panel">
        <div className="erp-panel-head">
          <div><h2 className="erp-panel-title">Projects</h2><p className="erp-panel-sub">Company projects and sites. Project details are managed by your administrator.</p></div>
          <span className="erp-chip"><strong>{projects.length}</strong> projects</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead><tr>
              <th className="px-5 py-3.5 text-left">Project Name</th>
              <th className="px-5 py-3.5 text-left">Code</th>
              <th className="px-5 py-3.5 text-left">Type</th>
              <th className="px-5 py-3.5 text-left">Manager</th>
              <th className="px-5 py-3.5 text-left">Status</th>
              <th className="px-5 py-3.5 text-left">Start</th>
              <th className="px-5 py-3.5 text-left">End</th>
            </tr></thead>
            <tbody>
              {loading ? [0, 1].map((i) => <tr key={i}><td colSpan={7} className="px-5 py-3"><div className="h-8 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" /></td></tr>)
                : projects.length === 0 ? <tr><td colSpan={7} className="px-5 py-8 text-center text-sm text-gray-400">No projects yet.</td></tr>
                : projects.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-4 text-sm font-semibold text-gray-900 dark:text-slate-100">
                      {p.name}{Number(p.isDefault) ? <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">Included</span> : null}
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{p.code || '—'}</td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{p.projectType || '—'}</td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{p.managerName || '—'}</td>
                    <td className="px-5 py-4"><span className={`erp-pill ${p.status === 'ACTIVE' ? 'erp-pill-good' : p.status === 'SUSPENDED' ? 'erp-pill-bad' : 'erp-pill-neutral'}`}>{p.status}</span></td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{when(p.startDate)}</td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{when(p.endDate)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="erp-panel">
        <div className="erp-panel-head">
          <div><h2 className="erp-panel-title">Additional Project Requests</h2><p className="erp-panel-sub">Pricing is quoted by the service administrator. Charges apply only after you accept them.</p></div>
          <span className="erp-chip"><strong>{requests.length}</strong> requests</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead><tr>
              <th className="px-5 py-3.5 text-left">Reference</th>
              <th className="px-5 py-3.5 text-left">Project</th>
              <th className="px-5 py-3.5 text-left">Status</th>
              <th className="px-5 py-3.5 text-left">Billing</th>
              <th className="px-5 py-3.5 text-center">Quoted Total</th>
              <th className="px-5 py-3.5 text-left">Payment</th>
              <th className="px-5 py-3.5 text-left">Requested</th>
              <th className="px-5 py-3.5 text-left">Actions</th>
            </tr></thead>
            <tbody>
              {requests.length === 0 ? <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-gray-400">No additional project requests.</td></tr>
                : requests.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-4 text-sm font-mono text-gray-700 dark:text-slate-300">{r.referenceNo}</td>
                    <td className="px-5 py-4 text-sm font-semibold text-gray-900 dark:text-slate-100">{r.projectName}{r.projectCode ? <span className="block text-[11px] font-normal text-gray-400">{r.projectCode}</span> : null}</td>
                    <td className="px-5 py-4"><span className={`erp-pill ${STATUS_TONE[r.status] ?? 'erp-pill-neutral'}`}>{r.status.replace(/_/g, ' ')}</span>
                      {r.rejectionReason && <span className="block max-w-48 text-[11px] text-red-500">{r.rejectionReason}</span>}
                      {r.quotationNotes && <span className="block max-w-48 text-[11px] text-gray-400">{r.quotationNotes}</span>}
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{r.billingCycle ? r.billingCycle.replace(/_/g, ' ') : '—'}{r.validUntil ? <span className="block text-[11px] text-gray-400">valid till {when(r.validUntil)}</span> : null}</td>
                    <td className="px-5 py-4 text-center text-sm tabular-nums text-gray-900 dark:text-slate-100">{Number(r.totalPayable) > 0 ? money(r.totalPayable, r.currency) : 'Awaiting quote'}</td>
                    <td className="px-5 py-4"><span className={`erp-pill ${r.paymentStatus === 'VERIFIED' ? 'erp-pill-good' : 'erp-pill-warn'}`}>{r.paymentStatus}</span></td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{when(r.createdAt)}<span className="block text-[11px] text-gray-400">{r.requestedByName || ''}</span></td>
                    <td className="px-5 py-4">
                      {r.status === 'QUOTATION_SENT' ? (
                        <button onClick={() => acceptCharges(r.id)} disabled={saving} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">Accept charges</button>
                      ) : <span className="text-xs text-gray-400">—</span>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {showRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => !saving && setShowRequest(false)}>
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-800" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <div><h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">Request New Project</h2><p className="text-xs text-gray-500 dark:text-slate-400">The service administrator reviews the request, quotes the charges, and activates the project after payment verification.</p></div>
              <button onClick={() => setShowRequest(false)} className="text-gray-400 hover:text-gray-600" aria-label="Close"><FiX /></button>
            </div>

            {pricing && (pricing.monthly || pricing.annual || pricing.oneTime) && (
              <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-200">
                <p className="font-semibold">Standard additional-project pricing</p>
                <p className="mt-1">
                  {pricing.monthly ? <>Monthly {money(pricing.monthly)} · </> : null}
                  {pricing.annual ? <>Annual {money(pricing.annual)} · </> : null}
                  {pricing.oneTime ? <>One-time {money(pricing.oneTime)} · </> : null}
                  GST {pricing.taxPercent}%
                </p>
                <p className="mt-1 opacity-80">Final charges are confirmed in the quotation before you accept them.</p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="erp-field sm:col-span-2"><span>Project Name *</span>
                <input value={form.projectName} onChange={(e) => setForm({ ...form, projectName: e.target.value })} placeholder="e.g. Riverside Site Phase 2" />
                {formErrors.projectName && <em className="text-[11px] not-italic text-red-500">{formErrors.projectName}</em>}
              </label>
              <label className="erp-field"><span>Project Code</span>
                <input value={form.projectCode} onChange={(e) => setForm({ ...form, projectCode: e.target.value })} placeholder="Optional short code" />
              </label>
              <label className="erp-field"><span>Project Type</span>
                <select value={form.projectType} onChange={(e) => setForm({ ...form, projectType: e.target.value })}>
                  <option value="">Select type…</option>
                  {['Construction', 'Manufacturing', 'Warehouse', 'Infrastructure', 'Other'].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label className="erp-field"><span>Location</span>
                <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="City / area" />
              </label>
              <label className="erp-field"><span>Project Manager</span>
                <input value={form.managerName} onChange={(e) => setForm({ ...form, managerName: e.target.value })} placeholder="Responsible person" />
              </label>
              <label className="erp-field sm:col-span-2"><span>Address</span>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Site address" />
              </label>
              <label className="erp-field"><span>Expected Start Date</span>
                <input type="date" value={form.expectedStart} onChange={(e) => setForm({ ...form, expectedStart: e.target.value })} />
              </label>
              <label className="erp-field"><span>Expected End Date</span>
                <input type="date" min={form.expectedStart || undefined} value={form.expectedEnd} onChange={(e) => setForm({ ...form, expectedEnd: e.target.value })} />
                {formErrors.expectedEnd && <em className="text-[11px] not-italic text-red-500">{formErrors.expectedEnd}</em>}
              </label>
              <label className="erp-field"><span>Required Warehouses</span>
                <input type="number" min={1} max={20} value={form.requiredWarehouses} onChange={(e) => setForm({ ...form, requiredWarehouses: e.target.value })} />
              </label>
              <label className="erp-field sm:col-span-2"><span>Reason for Additional Project *</span>
                <textarea rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Why is this project needed?" />
                {formErrors.reason && <em className="text-[11px] not-italic text-red-500">{formErrors.reason}</em>}
              </label>
              <label className="erp-field sm:col-span-2"><span>Additional Remarks</span>
                <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
              </label>
            </div>
            {formErrors.submit && <p className="mt-3 flex items-center gap-2 text-sm text-red-600"><FiAlertTriangle /> {formErrors.submit}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setShowRequest(false)} disabled={saving} className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700 dark:bg-slate-700 dark:text-slate-200">Cancel</button>
              <button onClick={submitRequest} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                {saving ? <FiRefreshCw className="animate-spin" /> : <FiClock />} {saving ? 'Submitting…' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
