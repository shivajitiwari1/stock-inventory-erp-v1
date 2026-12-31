'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import DateInput, { reportDateInputs } from '@/components/ui/DateInput';
import { displayDate } from '@/lib/dayFirstDate';
import { FiPlus, FiX, FiFileText } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface QuoteRow {
  id: string; docNo: string; supplierName: string | null; rfqId: string | null; rfqDocNo: string | null;
  status: string; totalAmount: string; quotationDate: string | null; itemCount: number;
}
interface QuoteItem { id: string; productName: string; unit: string; quantity: string; rate: string; amount: string; taxPercent: string | null }
interface QuoteDetail extends QuoteRow {
  items: QuoteItem[];
  validUntil: string | null;
  taxableAmount?: string; cgstAmount?: string; sgstAmount?: string; utgstAmount?: string; igstAmount?: string;
  supplyType?: string | null; taxSnapshot?: string | null; paymentTermSnapshot?: string | null;
  projectName?: string | null; departmentName?: string | null; dueDate?: string | null;
}
interface RfqOption { id: string; docNo: string; title: string | null; status: string }
interface RfqItem { id: string; productId: string; productName: string; unit: string; quantity: string }
interface SupplierOption { id: string; name: string }
interface TaxRateOption { id: string; name: string; ratePercent: string }
interface TermOption { id: string; name: string }

interface DraftLine { rfqItemId: string | null; productId: string; productName: string; unit: string; quantity: string; rate: string; taxPercent: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const fieldLabel = 'block mb-1 text-xs font-medium text-gray-600 dark:text-slate-300';
const fieldControl = `${input} w-full min-w-0`;

function dialogKeys(event: KeyboardEvent<HTMLDivElement>, close: () => void, canClose = true) {
  if (event.defaultPrevented) return;
  if (event.key === 'Escape' && canClose) {
    event.preventDefault();
    close();
    return;
  }
  if (event.key !== 'Tab') return;
  const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]'
  )).filter(element => element.tabIndex >= 0 && !element.closest('[aria-hidden="true"]') && element.getClientRects().length > 0);
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!first || !last) return;
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  SELECTED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

export default function QuotationsPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<QuoteDetail | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [rfqs, setRfqs] = useState<RfqOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [form, setForm] = useState({ rfqId: '', supplierId: '', quotationDate: '', validUntil: '', terms: '', taxProfileId: '', paymentTermsId: '', projectId: '', departmentId: '', workLocationId: '', costCentreId: '' });
  const [taxRates, setTaxRates] = useState<TaxRateOption[]>([]);
  const [terms, setTerms] = useState<TermOption[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [workLocations, setWorkLocations] = useState<{ id: string; name: string }[]>([]);
  const [costCentres, setCostCentres] = useState<{ id: string; name: string }[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');
  const createDateScope = useRef<HTMLDivElement>(null);
  const createErrorRef = useRef<HTMLParagraphElement>(null);
  const detailScope = useRef<HTMLDivElement>(null);
  const detailOpen = detail !== null;
  useEffect(() => {
    const dialog = showCreate ? createDateScope.current : detailOpen ? detailScope.current : null;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.querySelector<HTMLElement>('[data-dialog-initial-focus]')?.focus();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, [showCreate, detailOpen]);

  useEffect(() => {
    if (createError) createErrorRef.current?.focus();
  }, [createError]);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (status) sp.set('status', status);
      const res = await fetch(`/api/quotations?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, status]);

  // Deferred so the effect never calls setState synchronously (react-hooks rule).
  useEffect(() => {
    const timer = setTimeout(() => { void fetchRows(); }, 0);
    return () => clearTimeout(timer);
  }, [fetchRows]);

  const openCreate = async () => {
    setCreateError('');
    setShowCreate(true);
    if (!rfqs.length) {
      const data = await (await fetch('/api/rfqs?pageSize=100')).json();
      setRfqs((data.rows ?? []).filter((r: RfqOption) => ['APPROVED', 'SUBMITTED', 'CLOSED'].includes(r.status)));
    }
    if (!suppliers.length) {
      const data = await fetch('/api/suppliers').then((r) => r.json()).catch(() => []);
      setSuppliers(Array.isArray(data) ? data : data.rows ?? []);
    }
    if (!taxRates.length || !terms.length || !departments.length || !workLocations.length || !costCentres.length) {
      const [tr, pt, dp, wl, cc, pr] = await Promise.allSettled([
        fetch('/api/tax-rates').then((r) => r.ok ? r.json() : []),
        fetch('/api/masters/payment-terms').then((r) => r.ok ? r.json() : []),
        fetch('/api/masters/departments').then((r) => r.ok ? r.json() : []),
        fetch('/api/masters/work-locations').then((r) => r.ok ? r.json() : []),
        fetch('/api/masters/cost_centres').then((r) => r.ok ? r.json() : []),
        fetch('/api/projects/context').then((r) => r.ok ? r.json() : {}),
      ]);
      if (tr.status === 'fulfilled' && Array.isArray(tr.value)) setTaxRates(tr.value);
      if (pt.status === 'fulfilled' && Array.isArray(pt.value)) setTerms(pt.value);
      if (dp.status === 'fulfilled' && Array.isArray(dp.value)) setDepartments(dp.value);
      if (wl.status === 'fulfilled' && Array.isArray(wl.value)) setWorkLocations(wl.value);
      if (cc.status === 'fulfilled' && Array.isArray(cc.value)) setCostCentres(cc.value);
      if (pr.status === 'fulfilled' && Array.isArray((pr.value as { projects?: unknown }).projects)) setProjects((pr.value as { projects: { id: string; name: string }[] }).projects);
    }
  };

  const selectRfq = async (rfqId: string) => {
    setForm({ ...form, rfqId });
    setLines([]);
    if (!rfqId) return;
    const res = await fetch(`/api/rfqs/${rfqId}`);
    if (!res.ok) return;
    const rfq: { items: RfqItem[] } = await res.json();
    setLines(rfq.items.map((i) => ({
      rfqItemId: i.id, productId: i.productId, productName: i.productName, unit: i.unit,
      quantity: String(Number(i.quantity)), rate: '', taxPercent: '',
    })));
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/quotations/${id}`);
    if (res.ok) setDetail(await res.json());
  };

  const act = async (id: string, action: string) => {
    setMessage('');
    const res = await fetch(`/api/quotations/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `Quotation ${action}: ${data.status}` : (data.error ?? 'Action failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    if (saving || !reportDateInputs(createDateScope.current)) return;
    setSaving(true);
    setCreateError('');
    setMessage('');
    try {
      const res = await fetch('/api/quotations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rfqId: form.rfqId || undefined,
          supplierId: form.supplierId || undefined,
          quotationDate: form.quotationDate || undefined,
          validUntil: form.validUntil || undefined,
          terms: form.terms || undefined,
          taxProfileId: form.taxProfileId || undefined,
          paymentTermsId: form.paymentTermsId || undefined,
          projectId: form.projectId || undefined,
          departmentId: form.departmentId || undefined,
          workLocationId: form.workLocationId || undefined,
          costCentreId: form.costCentreId || undefined,
          items: lines.filter((l) => l.productId && Number(l.quantity) > 0 && l.rate !== '')
            .map((l) => ({
              rfqItemId: l.rfqItemId ?? undefined, productId: l.productId,
              quantity: Number(l.quantity), rate: Number(l.rate),
              taxPercent: l.taxPercent === '' ? undefined : Number(l.taxPercent),
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setCreateError(data.error ?? 'Create failed'); return; }
      setMessage(`Created ${data.docNo} (₹${Number(data.totalAmount).toLocaleString('en-IN')})`);
      setShowCreate(false);
      setLines([]);
      setForm({ rfqId: '', supplierId: '', quotationDate: '', validUntil: '', terms: '', taxProfileId: '', paymentTermsId: '', projectId: '', departmentId: '', workLocationId: '', costCentreId: '' });
      fetchRows();
      openDetail(data.id);
    } catch {
      setCreateError('Unable to confirm quotation creation. Check the quotation list before retrying.');
    } finally { setSaving(false); }
  };

  // Draft totals mirror the API exactly: per-line taxable amount (qty x rate),
  // per-line total including GST (the selected slab applies when a line has no
  // GST %), then grand total and derived GST amount.
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const selectedTaxRate = taxRates.find((t) => t.id === form.taxProfileId);
  const draft = lines.reduce((acc, l) => {
    const amount = round2((Number(l.quantity) || 0) * (Number(l.rate) || 0));
    const pct = l.taxPercent === '' ? Number(selectedTaxRate?.ratePercent ?? 0) : (Number(l.taxPercent) || 0);
    const lineTotal = round2(amount * (1 + pct / 100));
    return { subtotal: round2(acc.subtotal + amount), grand: round2(acc.grand + lineTotal) };
  }, { subtotal: 0, grand: 0 });
  const totalDraft = draft.grand;
  const gstDraft = round2(draft.grand - draft.subtotal);
  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Supplier Quotations</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Record supplier offers and select the winning quote</p>
        </div>
        {canDo('rfq', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Quotation
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by status" className={input}>
          <option value="">All statuses</option>
          {['DRAFT', 'SUBMITTED', 'SELECTED', 'REJECTED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Quote No</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">RFQ</th>
                <th className="px-4 py-2.5 text-center">Items</th>
                <th className="px-4 py-2.5 text-center">Total</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No quotations yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200"><button type="button" aria-label={`View quotation ${r.docNo}`} onClick={event => { event.stopPropagation(); void openDetail(r.id); }} className="text-blue-700 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500 rounded dark:text-blue-300">{r.docNo}</button></td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.rfqDocNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-center font-semibold text-gray-800 dark:text-slate-200">₹{Number(r.totalAmount).toLocaleString('en-IN')}</td>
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
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => { if (!saving) setShowCreate(false); }}>
          <div ref={createDateScope} role="dialog" aria-modal="true" aria-labelledby="quotation-create-title" onKeyDown={event => dialogKeys(event, () => setShowCreate(false), !saving)} className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 id="quotation-create-title" className="font-bold text-gray-800 dark:text-slate-100">New Supplier Quotation</h2>
              <button type="button" aria-label="Close quotation form" data-dialog-initial-focus disabled={saving} onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {createError && <p ref={createErrorRef} role="alert" tabIndex={-1} className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{createError}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="quotation-rfq" className={fieldLabel}>RFQ</label>
                  <select id="quotation-rfq" value={form.rfqId} onChange={(e) => selectRfq(e.target.value)} aria-label="Select RFQ" className={fieldControl}>
                    <option value="">RFQ (optional)…</option>
                    {rfqs.map((r) => <option key={r.id} value={r.id}>{r.docNo}</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="quotation-supplier" className={fieldLabel}>Supplier</label>
                  <select id="quotation-supplier" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} aria-label="Select supplier" className={fieldControl}>
                    <option value="">Supplier…</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="quotation-date" className="block mb-1 text-xs font-medium text-gray-600 dark:text-slate-300">Quotation Date</label>
                  <DateInput id="quotation-date" aria-label="Quotation Date" value={form.quotationDate} onValueChange={(quotationDate) => setForm(previous => ({ ...previous, quotationDate }))} className={input} />
                </div>
                <div className="min-w-0">
                  <label htmlFor="quotation-valid-until" className="block mb-1 text-xs font-medium text-gray-600 dark:text-slate-300">Valid Until</label>
                  <DateInput id="quotation-valid-until" aria-label="Valid Until" value={form.validUntil} onValueChange={(validUntil) => setForm(previous => ({ ...previous, validUntil }))} className={input} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="quotation-gst-slab" className={fieldLabel}>GST slab</label>
                  <select id="quotation-gst-slab" value={form.taxProfileId} onChange={(e) => setForm({ ...form, taxProfileId: e.target.value })} aria-label="GST slab" className={fieldControl}>
                    <option value="">GST slab…</option>
                    {taxRates.map((t) => <option key={t.id} value={t.id}>{t.name} ({Number(t.ratePercent)}%)</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="quotation-payment-terms" className={fieldLabel}>Payment terms</label>
                  <select id="quotation-payment-terms" value={form.paymentTermsId} onChange={(e) => setForm({ ...form, paymentTermsId: e.target.value })} aria-label="Payment terms" className={fieldControl}>
                    <option value="">Payment terms…</option>
                    {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="quotation-project" className={fieldLabel}>Project</label>
                  <select id="quotation-project" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} aria-label="Project" className={fieldControl}>
                    <option value="">Project (inherit)…</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="quotation-department" className={fieldLabel}>Department</label>
                  <select id="quotation-department" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} aria-label="Department" className={fieldControl}>
                    <option value="">Department (inherit)…</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="quotation-work-location" className={fieldLabel}>Work location</label>
                  <select id="quotation-work-location" value={form.workLocationId} onChange={(e) => setForm({ ...form, workLocationId: e.target.value })} aria-label="Work location" className={fieldControl}>
                    <option value="">Work location (inherit)…</option>
                    {workLocations.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="quotation-cost-centre" className={fieldLabel}>Cost centre</label>
                  <select id="quotation-cost-centre" value={form.costCentreId} onChange={(e) => setForm({ ...form, costCentreId: e.target.value })} aria-label="Cost centre" className={fieldControl}>
                    <option value="">Cost centre (inherit)…</option>
                    {costCentres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>

              {lines.length === 0 ? (
                <p className="text-sm text-gray-400 py-6 text-center">Select an RFQ to load its material lines.</p>
              ) : (
                <div className="space-y-2">
                  {lines.map((l, idx) => (
                    <fieldset key={idx} className="min-w-0 rounded-lg border border-gray-200 dark:border-slate-600 p-3">
                      <legend className="max-w-full px-1 text-sm font-medium text-gray-700 dark:text-slate-200 break-words">{l.productName} <span className="text-gray-500 dark:text-slate-400">({l.unit})</span></legend>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-start">
                        <div className="min-w-0">
                          <label htmlFor={`quotation-line-${idx}-quantity`} className={fieldLabel}>Quantity</label>
                          <input id={`quotation-line-${idx}-quantity`} type="number" min="0" step="any" value={l.quantity} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} className={fieldControl} />
                        </div>
                        <div className="min-w-0">
                          <label htmlFor={`quotation-line-${idx}-rate`} className={fieldLabel}>Rate</label>
                          <input id={`quotation-line-${idx}-rate`} type="number" min="0" step="any" value={l.rate} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, rate: e.target.value } : x))} className={fieldControl} />
                        </div>
                        <div className="min-w-0">
                          <label htmlFor={`quotation-line-${idx}-gst`} className={fieldLabel}>GST %</label>
                          <input id={`quotation-line-${idx}-gst`} type="number" min="0" step="any" value={l.taxPercent} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, taxPercent: e.target.value } : x))} className={fieldControl} />
                        </div>
                        <div className="min-w-0">
                          <span className={fieldLabel}>Amount</span>
                          <span className="block py-2 text-sm text-gray-700 dark:text-slate-300 tabular-nums break-words">{((Number(l.quantity) || 0) * (Number(l.rate) || 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                        </div>
                      </div>
                    </fieldset>
                  ))}
                  <div className="flex justify-end pt-1">
                    <dl className="grid grid-cols-[auto_auto] gap-x-8 gap-y-0.5 text-sm text-right tabular-nums">
                      <dt className="text-gray-500 dark:text-slate-400">Subtotal</dt>
                      <dd className="text-gray-700 dark:text-slate-300">₹{draft.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                      <dt className="text-gray-500 dark:text-slate-400">GST</dt>
                      <dd className="text-gray-700 dark:text-slate-300">₹{gstDraft.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                      <dt className="font-semibold text-gray-800 dark:text-slate-200">Grand total</dt>
                      <dd className="font-semibold text-gray-800 dark:text-slate-200">₹{totalDraft.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                    </dl>
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button disabled={saving} onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || !lines.length} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : 'Create Draft'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div ref={detailScope} role="dialog" aria-modal="true" aria-labelledby="quotation-detail-title" onKeyDown={event => dialogKeys(event, () => setDetail(null))} className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 id="quotation-detail-title" className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiFileText aria-hidden="true" /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'}{detail.rfqDocNo ? ` · RFQ ${detail.rfqDocNo}` : ''}</p>
              </div>
              <button type="button" aria-label="Close quotation detail" data-dialog-initial-focus onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                {detail.status === 'DRAFT' && canDo('rfq', 'edit') && (
                  <button onClick={() => act(detail.id, 'submit')} className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg">Submit</button>
                )}
                {detail.status === 'SUBMITTED' && canDo('rfq', 'approve') && (
                  <>
                    <button onClick={() => act(detail.id, 'select')} className="px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg">Select as winner</button>
                    <button onClick={() => act(detail.id, 'reject')} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg">Reject</button>
                  </>
                )}
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className={fieldLabel}>Quotation Date</dt>
                  <dd className="whitespace-nowrap font-medium text-gray-800 dark:text-slate-200">{displayDate(detail.quotationDate ?? '') || '—'}</dd>
                </div>
                <div>
                  <dt className={fieldLabel}>Valid Until</dt>
                  <dd className="whitespace-nowrap font-medium text-gray-800 dark:text-slate-200">{displayDate(detail.validUntil ?? '') || '—'}</dd>
                </div>
              </dl>
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Product</th><th className="py-1.5 text-center">Qty</th><th className="py-1.5 text-center">Rate</th><th className="py-1.5 text-center">Amount</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName} <span className="text-gray-400">({i.unit})</span></td>
                      <td className="py-1.5 text-center">{Number(i.quantity)}</td>
                      <td className="py-1.5 text-center">{Number(i.rate).toFixed(2)}</td>
                      <td className="py-1.5 text-center">{Number(i.amount).toFixed(2)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td colSpan={3} className="py-1.5 text-center">Total</td>
                    <td className="py-1.5 text-center">{Number(detail.totalAmount).toFixed(2)}</td>
                  </tr>
                </tbody>
              </table></div>
              {(Number(detail.cgstAmount) || Number(detail.sgstAmount) || Number(detail.utgstAmount) || Number(detail.igstAmount)) > 0 && (
                <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm border-t border-gray-100 dark:border-slate-700 pt-3">
                  {[['Taxable', detail.taxableAmount], ['CGST', detail.cgstAmount], ['SGST', detail.sgstAmount], ['UTGST', detail.utgstAmount], ['IGST', detail.igstAmount], ['Supply', detail.supplyType]].map(([label, value]) => (
                    <div key={String(label)}>
                      <dt className="text-[11px] uppercase text-gray-400">{String(label)}</dt>
                      <dd className="font-semibold text-gray-800 dark:text-slate-200 tabular-nums">{String(label) === 'Supply' ? String(value ?? '—') : `₹${Number(value ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {(detail.projectName || detail.departmentName) && (
                <p className="text-xs text-gray-500 dark:text-slate-400">{[detail.projectName, detail.departmentName].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
