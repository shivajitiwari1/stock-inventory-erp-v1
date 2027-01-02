'use client';
import DateInput, { reportDateInputs } from '@/components/ui/DateInput';
import PageLoader from '@/components/PageLoader';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiPlus, FiX, FiFileText, FiCheck, FiSend, FiSlash } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface LabourBill {
  id: string; docNo: string; billDate: string; contractorName: string | null;
  projectName?: string | null; departmentName?: string | null; taxProfileName?: string | null; paymentTermName?: string | null;
  grossAmount: string; taxAmount: string; cgstAmount?: string; sgstAmount?: string; utgstAmount?: string; igstAmount?: string;
  deductions: string; netPayable: string; status: string; dueDate?: string | null; itemCount?: number; payableId?: string | null;
  supplyType?: string | null; remarks?: string | null;
}
interface BillItem { id: string; workerName?: string | null; workDescription?: string | null; uom?: string | null; quantity: string; rate: string; taxPercent?: string | null; amount: string }
interface BillDetail extends LabourBill { items: BillItem[]; periodFrom?: string | null; periodTo?: string | null }
interface Option { id: string; name: string }
interface TaxRate extends Option { ratePercent: string }
interface Term extends Option { days?: number }
interface Contractor extends Option { gstNo?: string | null; state?: string | null; category?: string }

interface DraftLine { workerName: string; workDescription: string; uom: string; quantity: string; rate: string; taxPercent: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';
const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};
const money = (v: unknown) => `₹${(Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const emptyLine = (): DraftLine => ({ workerName: '', workDescription: '', uom: 'DAY', quantity: '1', rate: '', taxPercent: '' });

export default function LabourBillingPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<LabourBill[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<BillDetail | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const createDateScope = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [projects, setProjects] = useState<Option[]>([]);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [workLocations, setWorkLocations] = useState<Option[]>([]);
  const [costCentres, setCostCentres] = useState<Option[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [terms, setTerms] = useState<Term[]>([]);
  const [form, setForm] = useState({ contractorId: '', billDate: new Date().toISOString().slice(0, 10), periodFrom: '', periodTo: '', remarks: '', deductions: '', projectId: '', departmentId: '', workLocationId: '', costCentreId: '', taxProfileId: '', paymentTermsId: '' });
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (status) sp.set('status', status);
      if (search.trim()) sp.set('search', search.trim());
      const res = await fetch(`/api/labour-bills?${sp}`);
      if (!res.ok) throw new Error('Unable to load labour bills');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setRows([]); } finally { setLoading(false); }
  }, [page, status, search]);

  // Deferred so the effect never calls setState synchronously (react-hooks rule).
  useEffect(() => {
    const timer = setTimeout(() => { void fetchRows(); }, 0);
    return () => clearTimeout(timer);
  }, [fetchRows]);

  const openCreate = async () => {
    setShowCreate(true);
    if (!contractors.length) {
      const [c, p, d, w, cc, t, pt] = await Promise.all([
        fetch('/api/contractors').then((r) => r.ok ? r.json() : []).catch(() => []),
        fetch('/api/projects/context').then((r) => r.ok ? r.json() : {}).catch(() => ({})),
        fetch('/api/masters/departments').then((r) => r.ok ? r.json() : []).catch(() => []),
        fetch('/api/masters/work-locations').then((r) => r.ok ? r.json() : []).catch(() => []),
        fetch('/api/masters/cost_centres').then((r) => r.ok ? r.json() : []).catch(() => []),
        fetch('/api/tax-rates').then((r) => r.ok ? r.json() : []).catch(() => []),
        fetch('/api/masters/payment-terms').then((r) => r.ok ? r.json() : []).catch(() => []),
      ]);
      setContractors(Array.isArray(c) ? c : []);
      setProjects(Array.isArray((p as { projects?: Option[] }).projects) ? (p as { projects: Option[] }).projects : []);
      setDepartments(Array.isArray(d) ? d : []);
      setWorkLocations(Array.isArray(w) ? w : []);
      setCostCentres(Array.isArray(cc) ? cc : []);
      setTaxRates(Array.isArray(t) ? t : []);
      setTerms(Array.isArray(pt) ? pt : []);
    }
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/labour-bills/${id}`);
    if (res.ok) setDetail(await res.json());
  };

  const act = async (id: string, action: string, extra: Record<string, unknown> = {}) => {
    setMessage('');
    const res = await fetch(`/api/labour-bills/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) });
    const data = await res.json().catch(() => ({}));
    setMessage(res.ok ? `Bill ${action}: ${data.status}` : (data.error ?? 'Action failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    if (!reportDateInputs(createDateScope.current)) return;
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/labour-bills', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contractorId: form.contractorId || undefined,
          billDate: form.billDate,
          periodFrom: form.periodFrom || undefined,
          periodTo: form.periodTo || undefined,
          remarks: form.remarks || undefined,
          deductions: form.deductions || undefined,
          projectId: form.projectId || undefined,
          departmentId: form.departmentId || undefined,
          workLocationId: form.workLocationId || undefined,
          costCentreId: form.costCentreId || undefined,
          taxProfileId: form.taxProfileId || undefined,
          paymentTermsId: form.paymentTermsId || undefined,
          items: lines.filter((l) => (l.workDescription || l.workerName) && Number(l.quantity) > 0 && l.rate !== '').map((l) => ({
            workerName: l.workerName || undefined, workDescription: l.workDescription || undefined, uom: l.uom || undefined,
            quantity: Number(l.quantity), rate: Number(l.rate),
            taxPercent: l.taxPercent === '' ? undefined : Number(l.taxPercent),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      setMessage(`Created ${data.docNo} · net ${money(data.netPayable)}`);
      setShowCreate(false);
      setLines([emptyLine()]);
      setForm({ ...form, contractorId: '', remarks: '', deductions: '' });
      fetchRows();
      openDetail(data.id);
    } finally { setSaving(false); }
  };

  const selectedRate = taxRates.find((t) => t.id === form.taxProfileId);
  const draft = useMemo(() => {
    const slab = Number(selectedRate?.ratePercent ?? 0);
    const gross = lines.reduce((sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.rate) || 0), 0);
    const tax = lines.reduce((sum, l) => {
      const amount = (Number(l.quantity) || 0) * (Number(l.rate) || 0);
      const pct = l.taxPercent === '' ? slab : (Number(l.taxPercent) || 0);
      return sum + amount * pct / 100;
    }, 0);
    const total = gross + tax;
    return { gross, tax, total, net: total - (Number(form.deductions) || 0) };
  }, [lines, selectedRate, form.deductions]);

  const pages = Math.max(1, Math.ceil(total / 20));

  if (loading && !rows.length) return <PageLoader />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Labour Billing</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Contractor / labour service bills with GST, payment terms and payable tracking</p>
        </div>
        {canDo('po', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Labour Bill
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-col sm:flex-row gap-3">
        <input placeholder="Search by doc no or contractor…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search labour bills" className={`${input} flex-1`} />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by status" className={input}>
          <option value="">All statuses</option>
          {['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Doc No</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Contractor</th>
                <th className="px-4 py-2.5">Project</th>
                <th className="px-4 py-2.5 text-right">Gross</th>
                <th className="px-4 py-2.5 text-right">GST</th>
                <th className="px-4 py-2.5 text-right">Net payable</th>
                <th className="px-4 py-2.5">Due</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {rows.length === 0 ? <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">No labour bills yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{String(r.billDate).slice(0, 10)}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.contractorName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.projectName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{money(r.grossAmount)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{money(r.taxAmount)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{money(r.netPayable)}</td>
                    <td className="px-4 py-2.5 text-gray-500">{r.dueDate ? String(r.dueDate).slice(0, 10) : '—'}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-slate-700 text-sm text-gray-600 dark:text-slate-300">
          <span>Page {page} of {pages} · {total} total</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40">Prev</button>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowCreate(false)}>
          <div ref={createDateScope} className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[88vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Labour Bill</h2>
              <button onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700" aria-label="Close"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-4 gap-3 [&>*]:min-w-0 [&_select]:w-full [&_input]:w-full">
                <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Contractor</span>
                  <select value={form.contractorId} onChange={(e) => setForm({ ...form, contractorId: e.target.value })} aria-label="Contractor" className={input}>
                    <option value="">Select contractor</option>
                    {contractors.map((c) => <option key={c.id} value={c.id}>{c.name}{c.category ? ` (${c.category})` : ''}</option>)}
                  </select>
                </label>
                <div className="block"><label htmlFor="labour-bill-date" className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Bill Date</label>
                  <DateInput id="labour-bill-date" value={form.billDate} onValueChange={(iso) => setForm({ ...form, billDate: iso })} aria-label="Bill date" className={input} />
                </div>
                <div className="block"><label htmlFor="labour-period-from" className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Period From</label>
                  <DateInput id="labour-period-from" value={form.periodFrom} onValueChange={(iso) => setForm({ ...form, periodFrom: iso })} aria-label="Period from" className={input} />
                </div>
                <div className="block"><label htmlFor="labour-period-to" className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Period To</label>
                  <DateInput id="labour-period-to" value={form.periodTo} onValueChange={(iso) => setForm({ ...form, periodTo: iso })} aria-label="Period to" className={input} />
                </div>
                <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Project</span>
                  <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} aria-label="Project" className={input}>
                    <option value="">Select project</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Department</span>
                  <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} aria-label="Department" className={input}>
                    <option value="">Select department</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Work Location</span>
                  <select value={form.workLocationId} onChange={(e) => setForm({ ...form, workLocationId: e.target.value })} aria-label="Work location" className={input}>
                    <option value="">Select work location</option>
                    {workLocations.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Cost Centre</span>
                  <select value={form.costCentreId} onChange={(e) => setForm({ ...form, costCentreId: e.target.value })} aria-label="Cost centre" className={input}>
                    <option value="">Select cost centre</option>
                    {costCentres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">GST Slab</span>
                  <select value={form.taxProfileId} onChange={(e) => setForm({ ...form, taxProfileId: e.target.value })} aria-label="GST slab" className={input}>
                    <option value="">Select GST slab</option>
                    {taxRates.map((t) => <option key={t.id} value={t.id}>{t.name} ({Number(t.ratePercent)}%)</option>)}
                  </select>
                </label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Payment Terms</span>
                  <select value={form.paymentTermsId} onChange={(e) => setForm({ ...form, paymentTermsId: e.target.value })} aria-label="Payment terms" className={input}>
                    <option value="">Select payment terms</option>
                    {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Deductions</span>
                  <input placeholder="0" type="number" min="0" step="any" value={form.deductions} onChange={(e) => setForm({ ...form, deductions: e.target.value })} className={input} />
                </label>
              </div>

              {(contractors.length === 0 || departments.length === 0 || workLocations.length === 0 || costCentres.length === 0 || taxRates.length === 0 || terms.length === 0) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800/40 dark:bg-amber-900/20 dark:text-amber-300">
                  Some master lists are empty. Quick create:
                  <a href="/contractors" className="underline font-medium">Contractors</a>{' · '}
                  <a href="/departments" className="underline font-medium">Departments</a>{' · '}
                  <a href="/admin/masters?entity=work-locations" className="underline font-medium">Work Locations</a>{' · '}
                  <a href="/admin/masters?entity=cost_centres" className="underline font-medium">Cost Centres</a>{' · '}
                  <a href="/admin/masters?entity=taxes" className="underline font-medium">Tax Config</a>{' · '}
                  <a href="/admin/masters?entity=payment-terms" className="underline font-medium">Payment Terms</a>
                </div>
              )}
              <label className="block"><span className="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-400">Remarks</span>
              <textarea placeholder="Remarks…" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} rows={2} className={`${input} w-full`} />
              </label>

              <div className="space-y-2">
                <div className="hidden md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_60px_70px_80px_70px_90px_30px] gap-2 text-[11px] uppercase tracking-wide text-gray-400 px-1">
                  <span>Worker</span><span>Work description</span><span>UOM</span><span>Qty</span><span>Rate</span><span>GST %</span><span className="text-right">Amount</span><span />
                </div>
                {lines.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_60px_70px_80px_70px_90px_30px] gap-2 items-end md:items-center rounded-lg border border-gray-200 dark:border-slate-700 p-3 md:border-0 md:p-0">
                    <label className="block min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 md:sr-only">Worker</span><input value={l.workerName} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, workerName: e.target.value } : x))} placeholder="Worker / gang" className={`${input} w-full min-w-0`} /></label>
                    <label className="block min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 md:sr-only">Work description</span><input value={l.workDescription} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, workDescription: e.target.value } : x))} placeholder="Work done" className={`${input} w-full min-w-0`} /></label>
                    <label className="block min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 md:sr-only">UOM</span><input value={l.uom} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, uom: e.target.value } : x))} placeholder="DAY" className={`${input} w-full min-w-0`} /></label>
                    <label className="block min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 md:sr-only">Qty</span><input type="number" min="0" step="any" value={l.quantity} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} className={`${input} w-full min-w-0`} /></label>
                    <label className="block min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 md:sr-only">Rate</span><input type="number" min="0" step="any" value={l.rate} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, rate: e.target.value } : x))} className={`${input} w-full min-w-0`} /></label>
                    <label className="block min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 md:sr-only">GST %</span><input type="number" min="0" step="any" value={l.taxPercent} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, taxPercent: e.target.value } : x))} placeholder={selectedRate ? String(Number(selectedRate.ratePercent)) : ''} className={`${input} w-full min-w-0`} /></label>
                    <span className="text-sm text-right text-gray-700 dark:text-slate-300 tabular-nums">{((Number(l.quantity) || 0) * (Number(l.rate) || 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                    <button onClick={() => setLines(lines.length > 1 ? lines.filter((_, i) => i !== idx) : [emptyLine()])} className="text-gray-400 hover:text-red-500" aria-label="Remove line"><FiX /></button>
                  </div>
                ))}
                <button onClick={() => setLines([...lines, emptyLine()])} className="text-xs font-semibold text-blue-600 hover:underline">+ Add line</button>
              </div>

              <div className="flex justify-end pt-1">
                <dl className="grid grid-cols-[auto_auto] gap-x-8 gap-y-0.5 text-sm text-right tabular-nums">
                  <dt className="text-gray-500 dark:text-slate-400">Gross</dt>
                  <dd className="text-gray-700 dark:text-slate-300">{money(draft.gross)}</dd>
                  <dt className="text-gray-500 dark:text-slate-400">GST</dt>
                  <dd className="text-gray-700 dark:text-slate-300">{money(draft.tax)}</dd>
                  <dt className="text-gray-500 dark:text-slate-400">Deductions</dt>
                  <dd className="text-gray-700 dark:text-slate-300">{money(Number(form.deductions) || 0)}</dd>
                  <dt className="font-semibold text-gray-800 dark:text-slate-200">Net payable</dt>
                  <dd className="font-semibold text-gray-800 dark:text-slate-200">{money(draft.net)}</dd>
                </dl>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || !lines.some((l) => (l.workDescription || l.workerName) && l.rate !== '')} title={!lines.some((l) => (l.workDescription || l.workerName) && l.rate !== '') ? 'Add at least one line with worker/work description and rate' : ''} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving...' : 'Create Draft'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiFileText /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.contractorName ?? 'No contractor'}{detail.projectName ? ` · ${detail.projectName}` : ''}{detail.dueDate ? ` · due ${String(detail.dueDate).slice(0, 10)}` : ''}</p>
              </div>
              <button onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700" aria-label="Close"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                {detail.status === 'DRAFT' && canDo('po', 'edit') && (
                  <button onClick={() => act(detail.id, 'submit')} className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg flex items-center gap-1"><FiSend /> Submit</button>
                )}
                {detail.status === 'SUBMITTED' && canDo('po', 'approve') && (
                  <>
                    <button onClick={() => act(detail.id, 'approve')} className="px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg flex items-center gap-1"><FiCheck /> Approve</button>
                    <button onClick={() => { const reason = window.prompt('Rejection reason (min 3 chars)'); if (reason) act(detail.id, 'reject', { reason }); }} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg flex items-center gap-1"><FiSlash /> Reject</button>
                  </>
                )}
                {detail.payableId && <span className="text-[11px] text-gray-500">Payable: {detail.payableId}</span>}
              </div>
              <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                {[['Gross', detail.grossAmount], ['CGST', detail.cgstAmount], ['SGST', detail.sgstAmount], ['IGST', detail.igstAmount], ['Tax', detail.taxAmount], ['Deductions', detail.deductions], ['Net payable', detail.netPayable]].map(([label, value]) => (
                  <div key={String(label)}><dt className="text-[11px] uppercase text-gray-400">{String(label)}</dt><dd className="font-semibold text-gray-800 dark:text-slate-200 tabular-nums">{money(value)}</dd></div>
                ))}
              </dl>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Worker</th><th className="py-1.5">Work</th><th className="py-1.5 text-center">Qty</th><th className="py-1.5 text-center">Rate</th><th className="py-1.5 text-center">GST %</th><th className="py-1.5 text-center">Amount</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.workerName ?? '—'}</td>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.workDescription ?? '—'}</td>
                      <td className="py-1.5 text-center">{Number(i.quantity)} {i.uom ?? ''}</td>
                      <td className="py-1.5 text-center">{money(i.rate)}</td>
                      <td className="py-1.5 text-center">{i.taxPercent == null ? '—' : Number(i.taxPercent)}</td>
                      <td className="py-1.5 text-center">{money(i.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
