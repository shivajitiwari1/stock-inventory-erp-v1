'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FiAlertTriangle, FiArchive, FiBriefcase, FiCheckCircle, FiClock, FiEdit2, FiPlus, FiRefreshCw, FiTrash2, FiX } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import DateInput, { reportDateInputs } from '@/components/ui/DateInput';

interface Project {
  id: string; code: string; name: string; status: string; isDefault: number;
  projectType: string | null; managerName: string | null; startDate: string | null; endDate: string | null; suspendedAt: string | null;
  siteAddress?: string | null; city?: string | null; state?: string | null;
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
const when = (v: string | null) => {
  if (!v) return '—';
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00Z` : (v.includes('T') ? v : v.replace(' ', 'T') + 'Z');
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN');
};

const deriveProjectCode = (name: string) =>
  name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'PROJECT';

const notifyProjectsChanged = () => {
  try { window.dispatchEvent(new Event('erp:projects-changed')); } catch { /* ignore */ }
};

const emptyForm = {
  projectName: '', projectCode: '', projectType: '', location: '', address: '',
  expectedStart: '', expectedEnd: '', managerName: '', requiredWarehouses: '1', reason: '', remarks: '',
};

const emptyProjectForm = {
  name: '', code: '', projectType: '', managerName: '', startDate: '', endDate: '',
  siteAddress: '', city: '', state: '',
};
type ProjectForm = typeof emptyProjectForm;

const PROJECT_TYPES = ['Construction', 'Manufacturing', 'Warehouse', 'Infrastructure', 'Other'];
const DELETABLE_REQUEST_STATUSES = new Set(['REQUESTED', 'UNDER_REVIEW', 'QUOTATION_SENT', 'AWAITING_CUSTOMER_ACCEPTANCE', 'AWAITING_PAYMENT', 'REJECTED']);

const inputCls = 'w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:placeholder:text-slate-400';

export default function MyProjectsPage() {
  const { canDo } = useAuth();
  const canEdit = canDo('settings', 'edit');
  const canAdd = canDo('settings', 'add');
  const canDelete = canDo('settings', 'delete');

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

  const [showProjectForm, setShowProjectForm] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectForm, setProjectForm] = useState<ProjectForm>(emptyProjectForm);
  const [projectErrors, setProjectErrors] = useState<Record<string, string>>({});
  const [projectSaving, setProjectSaving] = useState(false);
  const [actionId, setActionId] = useState('');
  const projectModalRef = useRef<HTMLDivElement>(null);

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

  const openAddProject = () => {
    setEditingProject(null);
    setProjectForm(emptyProjectForm);
    setProjectErrors({});
    setShowProjectForm(true);
  };

  const openEditProject = (p: Project) => {
    setEditingProject(p);
    setProjectForm({
      name: p.name ?? '',
      code: p.code ?? '',
      projectType: p.projectType ?? '',
      managerName: p.managerName ?? '',
      startDate: p.startDate ?? '',
      endDate: p.endDate ?? '',
      siteAddress: p.siteAddress ?? '',
      city: p.city ?? '',
      state: p.state ?? '',
    });
    setProjectErrors({});
    setShowProjectForm(true);
  };

  const closeProjectForm = () => {
    if (projectSaving) return;
    setShowProjectForm(false);
    setEditingProject(null);
    setProjectErrors({});
  };

  const saveProject = async () => {
    if (!reportDateInputs(projectModalRef.current)) return;
    const errs: Record<string, string> = {};
    const name = projectForm.name.trim();
    if (name.length < 2) errs.name = 'Project name is required (at least 2 characters).';
    let code = projectForm.code.trim().toUpperCase();
    if (!code) code = deriveProjectCode(name);
    if (!/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(code)) errs.code = 'Use 1-40 letters, numbers, hyphen or underscore.';
    if (projectForm.startDate && projectForm.endDate && projectForm.endDate < projectForm.startDate) {
      errs.endDate = 'End date cannot be before the start date.';
    }
    setProjectErrors(errs);
    if (Object.keys(errs).length) return;

    setProjectSaving(true);
    setMessage('');
    try {
      const payload = {
        name,
        code,
        projectType: projectForm.projectType || null,
        managerName: projectForm.managerName.trim() || null,
        startDate: projectForm.startDate || null,
        endDate: projectForm.endDate || null,
        siteAddress: projectForm.siteAddress.trim() || null,
        city: projectForm.city.trim() || null,
        state: projectForm.state.trim() || null,
      };
      const url = editingProject ? `/api/masters/projects/${encodeURIComponent(editingProject.id)}` : '/api/masters/projects';
      const res = await fetch(url, {
        method: editingProject ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not save project');
      setMessage(editingProject ? `Project "${name}" updated.` : `Project "${name}" created.`);
      setShowProjectForm(false);
      setEditingProject(null);
      setProjectForm(emptyProjectForm);
      notifyProjectsChanged();
      await load();
    } catch (e) {
      setProjectErrors({ submit: e instanceof Error ? e.message : 'Could not save project' });
    } finally {
      setProjectSaving(false);
    }
  };

  const archiveProject = async (p: Project) => {
    if (!window.confirm(`Archive project "${p.name}"? It stays in history but is marked inactive.`)) return;
    setActionId(p.id);
    setMessage('');
    try {
      const res = await fetch(`/api/masters/projects/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not archive project');
      setMessage(`Project "${p.name}" archived.`);
      notifyProjectsChanged();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not archive project');
    } finally {
      setActionId('');
    }
  };

  const restoreProject = async (p: Project) => {
    setActionId(p.id);
    setMessage('');
    try {
      const res = await fetch(`/api/masters/projects/${encodeURIComponent(p.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ACTIVE' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not restore project');
      setMessage(`Project "${p.name}" restored.`);
      notifyProjectsChanged();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore project');
    } finally {
      setActionId('');
    }
  };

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

  const deleteRequest = async (r: ProjectRequest) => {
    if (!window.confirm(`Delete project request "${r.projectName}" (${r.referenceNo})? This cannot be undone.`)) return;
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch(`/api/projects/requests?id=${encodeURIComponent(r.id)}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? 'Could not delete request');
      setMessage(`Request ${r.referenceNo} deleted.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete request');
    } finally {
      setSaving(false);
    }
  };

  const activeProjects = projects.filter((p) => p.status === 'ACTIVE').length;
  const inactiveProjects = projects.length - activeProjects;
  const authorized = limits?.authorized ?? 1;
  const availableSlots = Math.max(0, authorized - activeProjects);
  const canAddDirectly = canEdit && (limits?.canCreateDirectly ?? false);
  const projectTypeOptions = [...new Set([...PROJECT_TYPES, ...(projectForm.projectType ? [projectForm.projectType] : [])])];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiBriefcase className="h-3.5 w-3.5" /> Company Administration</p>
          <h1 className="erp-page-title">Projects</h1>
          <p className="erp-page-sub">Manage your company&apos;s projects and sites. Create and edit projects directly within your plan limit, or request additional projects for administrator approval.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={load} className="erp-chip" style={{ cursor: 'pointer' }}><FiRefreshCw className={loading ? 'animate-spin' : ''} /> Refresh</button>
          {canEdit && (
            <button
              onClick={openAddProject}
              disabled={!canAddDirectly}
              title={canAddDirectly ? 'Add a project' : 'Project limit reached - request an additional project'}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-600 bg-white px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-400 dark:bg-transparent dark:text-blue-300 dark:hover:bg-blue-500/10"
            >
              <FiPlus /> Add Project
            </button>
          )}
          {canAdd && (
            <button onClick={() => { setShowRequest(true); setFormErrors({}); }} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
              <FiPlus /> Request New Project
            </button>
          )}
        </div>
      </div>

      {message && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-300"><FiCheckCircle /> {message}</div>}
      {error && <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-300"><FiAlertTriangle /> {error}</div>}

      <div className="erp-kpi-grid cols-4">
        <div className="erp-kpi erp-kpi-blue"><div className="erp-kpi-copy"><p className="erp-kpi-label">Project Limit</p><p className="erp-kpi-value">{authorized}</p><p className="erp-kpi-sub">{limits?.included ?? 1} included · {limits?.purchased ?? 0} additional</p></div></div>
        <div className="erp-kpi erp-kpi-green"><div className="erp-kpi-copy"><p className="erp-kpi-label">Active Projects</p><p className="erp-kpi-value">{activeProjects}</p><p className="erp-kpi-sub">{inactiveProjects} inactive</p></div></div>
        <div className="erp-kpi erp-kpi-violet"><div className="erp-kpi-copy"><p className="erp-kpi-label">Available Slots</p><p className="erp-kpi-value">{availableSlots}</p><p className="erp-kpi-sub">Within current plan</p></div></div>
        <div className="erp-kpi erp-kpi-amber"><div className="erp-kpi-copy"><p className="erp-kpi-label">Pending Project Requests</p><p className="erp-kpi-value">{limits?.pendingRequests ?? requests.filter((r) => !['ACTIVE', 'REJECTED', 'CANCELLED'].includes(r.status)).length}</p><p className="erp-kpi-sub">Awaiting review or payment</p></div></div>
      </div>

      <div className="erp-panel">
        <div className="erp-panel-head">
          <div><h2 className="erp-panel-title">Projects</h2><p className="erp-panel-sub">Create, edit, archive or restore projects. At least one active project is required.</p></div>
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
              <th className="px-5 py-3.5 text-left">Actions</th>
            </tr></thead>
            <tbody>
              {loading ? [0, 1].map((i) => <tr key={i}><td colSpan={8} className="px-5 py-3"><div className="h-8 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" /></td></tr>)
                : projects.length === 0 ? <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-gray-400">No projects yet. Add your first project to get started.</td></tr>
                : projects.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-4 text-sm font-semibold text-gray-900 dark:text-slate-100">
                      {p.name}
                      {Number(p.isDefault) ? <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">Included</span> : null}
                      {p.siteAddress ? <span className="block text-[11px] font-normal text-gray-400">{p.siteAddress}{p.city ? `, ${p.city}` : ''}</span> : null}
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{p.code || '—'}</td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{p.projectType || '—'}</td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{p.managerName || '—'}</td>
                    <td className="px-5 py-4"><span className={`erp-pill ${p.status === 'ACTIVE' ? 'erp-pill-good' : p.status === 'SUSPENDED' ? 'erp-pill-bad' : 'erp-pill-neutral'}`}>{p.status}</span></td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{when(p.startDate)}</td>
                    <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{when(p.endDate)}</td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-1.5">
                        {canEdit && (
                          <button onClick={() => openEditProject(p)} disabled={!!actionId} className="erp-icon-btn info" title="Edit project" aria-label={`Edit ${p.name}`}><FiEdit2 /></button>
                        )}
                        {canDelete && p.status !== 'INACTIVE' && (
                          <button onClick={() => archiveProject(p)} disabled={!!actionId} className="erp-icon-btn danger" title="Archive project" aria-label={`Archive ${p.name}`}><FiArchive /></button>
                        )}
                        {canEdit && p.status === 'INACTIVE' && (
                          <button onClick={() => restoreProject(p)} disabled={!!actionId} className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
                            {actionId === p.id ? 'Restoring…' : 'Restore'}
                          </button>
                        )}
                        {!canEdit && !canDelete && <span className="text-xs text-gray-400">—</span>}
                      </div>
                    </td>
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
                      <div className="flex items-center gap-1.5">
                        {r.status === 'QUOTATION_SENT' && canEdit && (
                          <button onClick={() => acceptCharges(r.id)} disabled={saving} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">Accept charges</button>
                        )}
                        {canDelete && DELETABLE_REQUEST_STATUSES.has(r.status) && (
                          <button onClick={() => deleteRequest(r)} disabled={saving} className="erp-icon-btn danger" title="Delete request" aria-label={`Delete request ${r.referenceNo}`}><FiTrash2 /></button>
                        )}
                        {!(r.status === 'QUOTATION_SENT' && canEdit) && !(canDelete && DELETABLE_REQUEST_STATUSES.has(r.status)) && (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {showProjectForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={closeProjectForm}>
          <div ref={projectModalRef} className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-800" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">{editingProject ? 'Edit Project' : 'Add Project'}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{editingProject ? 'Update project details for your company.' : 'Create a new project within your plan limit.'}</p>
              </div>
              <button onClick={closeProjectForm} className="text-gray-400 hover:text-gray-600" aria-label="Close"><FiX /></button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="erp-field sm:col-span-2">
                <span>Project Name *</span>
                <input value={projectForm.name} onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })} placeholder="e.g. Riverside Site Phase 2" maxLength={150} className={inputCls} />
                {projectErrors.name && <em className="text-[11px] not-italic text-red-500">{projectErrors.name}</em>}
              </div>
              <div className="erp-field">
                <span>Project Code</span>
                <input value={projectForm.code} onChange={(e) => setProjectForm({ ...projectForm, code: e.target.value.toUpperCase() })} placeholder="Leave blank to generate from name" maxLength={40} className={`${inputCls} font-mono`} />
                {projectErrors.code && <em className="text-[11px] not-italic text-red-500">{projectErrors.code}</em>}
              </div>
              <div className="erp-field">
                <span>Project Type</span>
                <select aria-label="Project type" value={projectForm.projectType} onChange={(e) => setProjectForm({ ...projectForm, projectType: e.target.value })} className={inputCls}>
                  <option value="">Select type…</option>
                  {projectTypeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="erp-field">
                <span>Project Manager</span>
                <input value={projectForm.managerName} onChange={(e) => setProjectForm({ ...projectForm, managerName: e.target.value })} placeholder="Responsible person" maxLength={120} className={inputCls} />
              </div>
              <div className="erp-field">
                <span>City</span>
                <input value={projectForm.city} onChange={(e) => setProjectForm({ ...projectForm, city: e.target.value })} placeholder="City / area" maxLength={100} className={inputCls} />
              </div>
              <div className="erp-field">
                <span>State</span>
                <input value={projectForm.state} onChange={(e) => setProjectForm({ ...projectForm, state: e.target.value })} placeholder="State" maxLength={100} className={inputCls} />
              </div>
              <div className="erp-field">
                <span>Start Date</span>
                <DateInput id="project-start-date" value={projectForm.startDate} onValueChange={(iso) => setProjectForm({ ...projectForm, startDate: iso })} className={inputCls} aria-label="Project start date" />
              </div>
              <div className="erp-field">
                <span>End Date</span>
                <DateInput id="project-end-date" value={projectForm.endDate} onValueChange={(iso) => setProjectForm({ ...projectForm, endDate: iso })} min={projectForm.startDate || undefined} className={inputCls} aria-label="Project end date" />
                {projectErrors.endDate && <em className="text-[11px] not-italic text-red-500">{projectErrors.endDate}</em>}
              </div>
              <div className="erp-field sm:col-span-2">
                <span>Site Address</span>
                <input value={projectForm.siteAddress} onChange={(e) => setProjectForm({ ...projectForm, siteAddress: e.target.value })} placeholder="Site address" maxLength={300} className={inputCls} />
              </div>
            </div>

            {projectErrors.submit && <p className="mt-3 flex items-center gap-2 text-sm text-red-600"><FiAlertTriangle /> {projectErrors.submit}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={closeProjectForm} disabled={projectSaving} className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700 dark:bg-slate-700 dark:text-slate-200">Cancel</button>
              <button onClick={saveProject} disabled={projectSaving} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                {projectSaving ? <FiRefreshCw className="animate-spin" /> : editingProject ? <FiEdit2 /> : <FiPlus />}
                {projectSaving ? 'Saving…' : editingProject ? 'Save Changes' : 'Create Project'}
              </button>
            </div>
          </div>
        </div>
      )}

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
                <input value={form.projectName} onChange={(e) => setForm({ ...form, projectName: e.target.value })} placeholder="e.g. Riverside Site Phase 2" className={inputCls} />
                {formErrors.projectName && <em className="text-[11px] not-italic text-red-500">{formErrors.projectName}</em>}
              </label>
              <label className="erp-field"><span>Project Code</span>
                <input value={form.projectCode} onChange={(e) => setForm({ ...form, projectCode: e.target.value })} placeholder="Optional short code" className={inputCls} />
              </label>
              <label className="erp-field"><span>Project Type</span>
                <select value={form.projectType} onChange={(e) => setForm({ ...form, projectType: e.target.value })} className={inputCls}>
                  <option value="">Select type…</option>
                  {PROJECT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label className="erp-field"><span>Location</span>
                <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="City / area" className={inputCls} />
              </label>
              <label className="erp-field"><span>Project Manager</span>
                <input value={form.managerName} onChange={(e) => setForm({ ...form, managerName: e.target.value })} placeholder="Responsible person" className={inputCls} />
              </label>
              <label className="erp-field sm:col-span-2"><span>Address</span>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Site address" className={inputCls} />
              </label>
              <label className="erp-field"><span>Expected Start Date</span>
                <input type="date" value={form.expectedStart} onChange={(e) => setForm({ ...form, expectedStart: e.target.value })} className={inputCls} />
              </label>
              <label className="erp-field"><span>Expected End Date</span>
                <input type="date" min={form.expectedStart || undefined} value={form.expectedEnd} onChange={(e) => setForm({ ...form, expectedEnd: e.target.value })} className={inputCls} />
                {formErrors.expectedEnd && <em className="text-[11px] not-italic text-red-500">{formErrors.expectedEnd}</em>}
              </label>
              <label className="erp-field"><span>Required Warehouses</span>
                <input type="number" min={1} max={20} value={form.requiredWarehouses} onChange={(e) => setForm({ ...form, requiredWarehouses: e.target.value })} className={inputCls} />
              </label>
              <label className="erp-field sm:col-span-2"><span>Reason for Additional Project *</span>
                <textarea rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Why is this project needed?" className={inputCls} />
                {formErrors.reason && <em className="text-[11px] not-italic text-red-500">{formErrors.reason}</em>}
              </label>
              <label className="erp-field sm:col-span-2"><span>Additional Remarks</span>
                <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={inputCls} />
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
