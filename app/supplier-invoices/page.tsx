'use client';
import { MAX_UPLOAD_MB, prepareUpload } from '@/lib/prepareUpload';
import { reportDateInputs } from '@/components/ui/DateInput';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FiPlus, FiX, FiPaperclip, FiSearch, FiEye, FiDownload, FiTrash2, FiAlertTriangle, FiCheckCircle } from 'react-icons/fi';
import Link from 'next/link';
import { useAuth } from '@/components/AuthContext';
import { useSidebar } from '@/components/SidebarContext';
import DocumentUploader, { type DocItem } from '@/components/DocumentUploader';
import { FormDatePicker, FormFileUpload, FormInput, FormSection, FormSelect } from '@/components/ui/form';
import { useProject } from '@/components/ProjectContext';
import { loadInvoiceOptionList } from '@/lib/supplier-invoice-option-list';

interface InvRow {
  id: string; docNo: string; supplierName: string | null; invoiceNo: string | null; status: string;
  totalAmount: string; itemCount: number; createdAt: string;
  attachmentCount?: number; projectId?: string | null;
}
interface InvItem { id: string; productId: string; hsn?: string | null; productName: string; unit: string; quantity: string; rate: string; taxPercent: string | null; amount: string }
interface MatchLine {
  productId: string; productName: string; unit: string | null;
  invoiceQty: number; invoiceRate: number; invoiceTaxPercent: number | null;
  grnReceivedQty: number | null; grnAcceptedQty: number | null; returnedQty: number | null; previouslyInvoicedQty: number | null; remainingBillableQty: number | null;
  poOrderedQty: number | null; poRate: number | null; poTaxPercent: number | null;
  rateVariance: number | null; rateVariancePct: number | null; qtyVariance: number | null;
  flags: string[];
}
interface MatchBlocker { code: string; message: string }
interface MatchResult {
  grnDocNo: string | null; grnStatus: string | null;
  poDocNo: string | null; poStatus: string | null; poApproved: boolean;
  ok: boolean; blockers: MatchBlocker[]; warnings: MatchBlocker[];
  priceVarianceApproved: boolean;
  lines: MatchLine[];
  summary: { lineCount: number; totalInvoiceQty: number; totalRemainingQty: number; maxRateVariancePct: number };
}
interface InvDetail extends InvRow {
  items: InvItem[]; matchResult: MatchResult; subtotal: string; taxAmount: string;
  grnId: string | null; poId: string | null; createdBy?: string | null;
  invoiceDate?: string | null; dueDate?: string | null; paymentBlockReason?: string | null; cancellationReason?: string | null;
  projectId?: string | null; departmentId?: string | null; workLocationId?: string | null;
  costCentreId?: string | null; remarks?: string | null;
  supplierId?: string | null; taxProfileId?: string | null; paymentTermsId?: string | null; draftVersion?: string | null;
}
interface GrnBillableLine { productId: string; productName: string; unit: string; poRate: number | null; taxPercent: number | null; grnAcceptedQty: number; returnedQty: number; previouslyInvoicedQty: number; remainingBillableQty: number }
interface GrnLinesInfo { grn: { id: string; docNo: string; status: string; supplierId: string | null; supplierName: string | null }; po: { id: string; docNo: string; status: string; approved: boolean } | null; lines: GrnBillableLine[] }
interface Attachment { id: string; category: string; invoiceId?: string | null; fileName: string; storedPath: string; mimeType: string; sizeBytes: number; uploadedByName: string | null; createdAt: string }
interface Option { id: string; name: string }
interface TaxRateOption extends Option { ratePercent: string; taxCategory?: string | null }
interface GrnOption { id: string; docNo: string; mrnNo: string | null; supplierId: string | null; supplierName: string | null; status: string }

interface DraftLine { id?: string; hsn?: string | null; productId: string; productName: string; quantity: string; rate: string; taxPercent: string }

const EMPTY_INVOICE_FORM = {
  supplierId: '', invoiceNo: '', invoiceDate: '', dueDate: '', grnId: '', poId: '', remarks: '',
  taxProfileId: '', paymentTermsId: '', projectId: '', departmentId: '', workLocationId: '', costCentreId: '',
};
const EMPTY_DRAFT_LINE: DraftLine = { productId: '', productName: '', quantity: '', rate: '', taxPercent: '' };

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

/** DD/MM/YYYY display for date-only values (never shifts the day). */
const fmtDate = (v?: string | null) => {
  if (!v) return '—';
  const s = String(v).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
};
const TONE: Record<string, string> = {
  good: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  warn: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  bad: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  neutral: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
};
const matchBadge = (m: MatchResult | null): { label: string; tone: string } => {
  if (!m) return { label: 'Not checked', tone: 'neutral' };
  if (!m.grnDocNo) return { label: 'GRN Missing', tone: 'bad' };
  if (!m.poDocNo) return { label: 'Purchase Order Missing', tone: 'bad' };
  if (!m.poApproved) return { label: 'PO Not Approved', tone: 'bad' };
  if (m.lines.some((l) => l.flags.includes('NO_PO_RATE'))) return { label: 'PO Rate Not Available', tone: 'bad' };
  if (m.lines.some((l) => l.flags.includes('RATE_DIFF'))) return { label: 'Price Mismatch', tone: 'warn' };
  if (m.lines.some((l) => l.flags.includes('QTY_OVER_GRN'))) return { label: 'Quantity Mismatch', tone: 'bad' };
  if (!m.ok) return { label: 'Matching Failed', tone: 'bad' };
  return { label: '3-Way Match Passed', tone: 'good' };
};
 
const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  PAID: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  CANCELLED: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

const FLAG_STYLES: Record<string, string> = {
  QTY_OVER_GRN: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  RATE_DIFF: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  RATE_DIFF_APPROVED: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  NO_GRN: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  NO_PO: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  PO_NOT_APPROVED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  NO_PO_RATE: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  PRODUCT_NOT_IN_GRN: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  TAX_DIFF: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
};

export default function SupplierInvoicesPage() {
  const { canDo, canView, user } = useAuth();
  const { projects, selectedProjectId } = useProject();
  const { isOpen, isMobile } = useSidebar();
  // Keep wide modals inside the content area instead of under the sidebar.
  const overlayStyle = !isMobile ? { left: isOpen ? 288 : 84 } : undefined;
  const [rows, setRows] = useState<InvRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [projectFilterOverride, setProjectFilter] = useState<string | null>(null);
  const projectFilter = projectFilterOverride ?? selectedProjectId;
  const [search, setSearch] = useState('');
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<InvDetail | null>(null);
  const [detailAttachments, setDetailAttachments] = useState<Attachment[]>([]);
  const [invoiceDocs, setInvoiceDocs] = useState<DocItem[]>([]);
  const [docCategory, setDocCategory] = useState('SUPPLIER_INVOICE');
  const [docUploading, setDocUploading] = useState(false);
  const [docBusyId, setDocBusyId] = useState<string | null>(null);
  const [grnDocBusyId, setGrnDocBusyId] = useState<string | null>(null);
  const [grnDocError, setGrnDocError] = useState('');

  const loadInvoiceDocs = async (id: string) => {
    const res = await fetch(`/api/documents?entityType=supplier_invoice&entityId=${encodeURIComponent(id)}`);
    if (res.ok) { const d = await res.json(); setInvoiceDocs(Array.isArray(d) ? d : []); } else { setInvoiceDocs([]); }
  };
  const uploadInvoiceDocs = async (files: File[], category: string) => {
    if (!detail) return;
    setDocUploading(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('entityType', 'supplier_invoice');
        fd.append('entityId', detail.id);
        fd.append('category', category);
        fd.append('file', file);
        const res = await fetch('/api/documents', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Upload failed for ${file.name}`);
      }
      await loadInvoiceDocs(detail.id);
      fetchRows();
    } finally { setDocUploading(false); }
  };
  const deleteInvoiceDoc = async (docId: string) => {
    if (!detail) return;
    setDocBusyId(docId);
    try {
      const res = await fetch(`/api/documents?id=${encodeURIComponent(docId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      await loadInvoiceDocs(detail.id);
      fetchRows();
    } finally { setDocBusyId(null); }
  };
  const [showCreate, setShowCreate] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [optionsError, setOptionsError] = useState('');
  const [unavailableOptions, setUnavailableOptions] = useState<string[]>([]);
  const optionsRequest = useRef(0);
  const [editing, setEditing] = useState<InvDetail | null>(null);
  const createDateScope = useRef<HTMLDivElement>(null);
  const [suppliers, setSuppliers] = useState<Option[]>([]);
  const [products, setProducts] = useState<Option[]>([]);
  const [grns, setGrns] = useState<GrnOption[]>([]);
  const [pos, setPos] = useState<{ id: string; docNo: string; supplierId: string | null; supplierName: string | null; status: string }[]>([]);
  const [form, setForm] = useState({ ...EMPTY_INVOICE_FORM });
  const [taxRates, setTaxRates] = useState<TaxRateOption[]>([]);
  const [terms, setTerms] = useState<Option[]>([]);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [workLocations, setWorkLocations] = useState<Option[]>([]);
  const [costCentres, setCostCentres] = useState<Option[]>([]);
  const [lines, setLines] = useState<DraftLine[]>([{ ...EMPTY_DRAFT_LINE }]);
  const [saving, setSaving] = useState(false);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [grnLinesInfo, setGrnLinesInfo] = useState<GrnLinesInfo | null>(null);
  const [varianceReason, setVarianceReason] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [acting, setActing] = useState<string | null>(null);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (status) sp.set('status', status);
      if (search.trim()) sp.set('search', search.trim());
      if (projectFilter) sp.set('projectId', projectFilter);
      const res = await fetch(`/api/supplier-invoices?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
      setStatusCounts(data.statusCounts ?? {});
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, status, search, projectFilter]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openCreate = async () => {
    setEditing(null);
    setMessage('');
    setForm({ ...EMPTY_INVOICE_FORM });
    setLines([{ ...EMPTY_DRAFT_LINE }]);
    setInvoiceFile(null);
    setGrnLinesInfo(null);
    setFormErrors({});
    setShowCreate(true);
    await loadOptions();
  };

  const closeCreate = () => {
    if (saving) return;
    optionsRequest.current++;
    setShowCreate(false);
  };

  const loadOptions = async (invoice?: InvDetail) => {
    const request = ++optionsRequest.current;
    setLoadingOptions(true);
    setOptionsError('');
    setUnavailableOptions([]);
    try {
      // Load independent lookups concurrently within their two existing groups.
      // Always refresh the master lists, including empty, newly added, or archived terms.
      const available = <T,>(rows: T[]) => ({ rows, unavailable: null });
      const [sp, pr, gr, po] = await Promise.all([
        suppliers.length ? available(suppliers) : loadInvoiceOptionList<Option>('/api/suppliers', 'Suppliers', 'array-or-rows'),
        products.length ? available(products) : loadInvoiceOptionList<Option>('/api/products', 'Products', 'array-or-rows'),
        grns.length ? available(grns) : loadInvoiceOptionList<GrnOption>('/api/grn?status=POSTED&pageSize=100', 'GRNs', 'rows', true),
        pos.length ? available(pos) : loadInvoiceOptionList<(typeof pos)[number]>('/api/po?pageSize=100', 'Purchase orders', 'rows', true),
      ]);
      const [tr, pt, dp, wl, cc] = await Promise.all([
        loadInvoiceOptionList<TaxRateOption>('/api/tax-rates', 'GST slabs', 'array', true),
        loadInvoiceOptionList<Option>('/api/masters/payment-terms', 'Payment terms', 'array', true),
        loadInvoiceOptionList<Option>('/api/masters/departments', 'Departments', 'array', true),
        loadInvoiceOptionList<Option>('/api/masters/work-locations', 'Work locations', 'array', true),
        loadInvoiceOptionList<Option>('/api/masters/cost_centres', 'Cost centres', 'array', true),
      ]);
      if (request !== optionsRequest.current) return;
      setSuppliers(sp.rows);
      setProducts(pr.rows);
      setGrns(gr.rows);
      setPos(po.rows.filter((p) => ['APPROVED', 'ISSUED', 'PARTIAL_RECEIVED', 'RECEIVED'].includes(p.status)));
      setTaxRates(tr.rows);
      setTerms(pt.rows);
      setDepartments(dp.rows);
      setWorkLocations(wl.rows);
      setCostCentres(cc.rows);
      setUnavailableOptions([sp, pr, gr, po, tr, pt, dp, wl, cc].flatMap((result) => result.unavailable ? [result.unavailable] : []));
      if (invoice?.grnId && !await loadGrnLines(invoice.grnId, invoice.poId ?? undefined, invoice.id, request)) {
        if (request === optionsRequest.current) setMessage('Could not load current GRN quantities. Reopen the draft to retry; the server still validates quantities.');
      }
    } catch (error) {
      if (request === optionsRequest.current) setOptionsError(error instanceof Error ? error.message : 'Could not load all invoice options.');
    } finally {
      if (request === optionsRequest.current) setLoadingOptions(false);
    }
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/supplier-invoices/${id}`);
    if (!res.ok) return;
    const data: InvDetail = await res.json();
    setDetail(data);
    setCancelOpen(false);
    setCancelReason('');
    setCancelError('');
    setPaymentRef('');
    setDetailAttachments([]);
    loadInvoiceDocs(data.id);
    if (data.grnId) {
      // Scope attachments to this invoice - a GRN can be shared by several invoices.
      const att = await fetch(`/api/grn/${data.grnId}/attachments?invoiceId=${encodeURIComponent(data.id)}`);
      if (att.ok) setDetailAttachments(await att.json());
    }
  };

  const deleteGrnDoc = async (attachmentId: string) => {
    if (!detail?.grnId) return;
    if (!window.confirm('Delete this uploaded document? This cannot be undone.')) return;
    setGrnDocBusyId(attachmentId);
    setGrnDocError('');
    try {
      const res = await fetch(`/api/grn/${detail.grnId}/attachments?attachmentId=${encodeURIComponent(attachmentId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setDetailAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
      fetchRows();
    } catch (e) {
      setGrnDocError(e instanceof Error ? e.message : 'Delete failed');
    } finally { setGrnDocBusyId(null); }
  };

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!detail || acting !== null) return;
    setMessage('');
    setActing(action);
    try {
      const res = await fetch(`/api/supplier-invoices/${detail.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, paymentRef: action === 'mark-paid' ? paymentRef : undefined, ...extra }),
      });
      const data = await res.json();
      setMessage(res.ok ? `${action}: ${data.status}` : (data.error ?? 'Action failed'));
      if (action === 'cancel' && !res.ok) {
        setCancelError(data.error ?? 'Cancellation failed');
        return;
      }
      if (action === 'cancel') {
        setCancelOpen(false);
        setCancelReason('');
        setCancelError('');
      }
      if (action === 'reject') setRejectError(res.ok ? '' : (data.error ?? 'Reject failed'));
      if (res.ok && action === 'reject') { setRejectOpen(false); setRejectReason(''); }
      await openDetail(detail.id);
      await fetchRows();
    } catch {
      if (action === 'cancel') setCancelError('Unable to confirm cancellation. Reopen the invoice to check its status before retrying.');
      else setMessage('Unable to confirm action. Reopen the invoice to check its status.');
    } finally { setActing(null); }
  };

  const approveVariance = async () => {
    if (!detail) return;
    if (varianceReason.trim().length < 5) { setMessage('Enter a reason (at least 5 characters) for the price variance'); return; }
    setActing('approve-variance');
    try {
      const res = await fetch(`/api/supplier-invoices/${detail.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve-variance', reason: varianceReason }),
      });
      const data = await res.json();
      setMessage(res.ok ? 'Price variance approved' : (data.error ?? 'Variance approval failed'));
      if (res.ok) setVarianceReason('');
      openDetail(detail.id);
    } finally { setActing(null); }
  };

  const loadGrnLines = async (grnId: string, poId?: string, invoiceId?: string, optionRequest?: number): Promise<GrnLinesInfo | null> => {
    setGrnLinesInfo(null);
    if (!grnId) return null;
    const qs = new URLSearchParams({ grnId });
    if (poId) qs.set('poId', poId);
    if (invoiceId) qs.set('invoiceId', invoiceId);
    const res = await fetch(`/api/supplier-invoices/grn-lines?${qs}`);
    if (!res.ok) return null;
    const data: GrnLinesInfo = await res.json();
    if (optionRequest === undefined || optionRequest === optionsRequest.current) setGrnLinesInfo(data);
    return data;
  };
  const openEdit = async (invoice: InvDetail) => {
    if (!invoice.draftVersion) return;
    setEditing(invoice);
    setMessage('');
    setForm({
      supplierId: invoice.supplierId ?? '', invoiceNo: invoice.invoiceNo ?? '',
      invoiceDate: invoice.invoiceDate?.slice(0, 10) ?? '', dueDate: invoice.dueDate?.slice(0, 10) ?? '',
      grnId: invoice.grnId ?? '', poId: invoice.poId ?? '', remarks: invoice.remarks ?? '',
      taxProfileId: invoice.taxProfileId ?? '', paymentTermsId: invoice.paymentTermsId ?? '',
      projectId: invoice.projectId ?? '', departmentId: invoice.departmentId ?? '',
      workLocationId: invoice.workLocationId ?? '', costCentreId: invoice.costCentreId ?? '',
    });
    setLines(invoice.items.map((item) => ({
      id: item.id, productId: item.productId, productName: item.productName,
      quantity: String(item.quantity), rate: String(item.rate), taxPercent: String(item.taxPercent ?? 0), hsn: item.hsn,
    })));
    setInvoiceFile(null);
    setFormErrors({});
    setGrnLinesInfo(null);
    setDetail(null);
    setShowCreate(true);
    await loadOptions(invoice);
  };
  const editSelectedDraft = () => detail ? openEdit(detail) : undefined;
  const applyGrnLines = (info: GrnLinesInfo) => {
    const billable = info.lines.filter((l) => l.remainingBillableQty > 0);
    if (!billable.length) return;
    setLines(billable.map((l) => ({
      productId: l.productId, productName: l.productName,
      quantity: String(l.remainingBillableQty),
      rate: l.poRate === null ? '' : String(l.poRate),
      taxPercent: l.taxPercent === null ? '' : String(l.taxPercent),
    })));
  };
  /** Fill empty rate/tax cells from the approved PO rate (never overwrite typed values). */
  const applyPoRates = (info: GrnLinesInfo) => {
    setLines((prev) => prev.map((l) => {
      const found = info.lines.find((x) => x.productId === l.productId);
      if (!found) return l;
      return {
        ...l,
        rate: l.rate || (found.poRate !== null ? String(found.poRate) : ''),
        taxPercent: l.taxPercent || (found.taxPercent !== null ? String(found.taxPercent) : ''),
      };
    }));
  };
  const onGrnChange = async (grnId: string) => {
    setForm((f) => ({ ...f, grnId }));
    const untouched = lines.every((l) => !l.productId && !l.quantity && !l.rate && !l.taxPercent);
    const info = await loadGrnLines(grnId, form.poId || undefined);
    if (info?.po) setForm((f) => ({ ...f, poId: f.poId || info.po!.id }));
    if (info && untouched) applyGrnLines(info);
  };
  const onPoChange = async (poId: string) => {
    setForm((f) => ({ ...f, poId }));
    if (!form.grnId) return;
    const info = await loadGrnLines(form.grnId, poId || undefined);
    if (info) applyPoRates(info);
  };
  const onLineProduct = (idx: number, productId: string) => {
    const info = grnLinesInfo?.lines.find((l) => l.productId === productId);
    setLines(lines.map((x, i) => i === idx ? {
      ...x, productId, hsn: x.productId === productId ? x.hsn : undefined, productName: info?.productName ?? products.find((p) => p.id === productId)?.name ?? x.productName,
      rate: x.rate || (info?.poRate != null ? String(info.poRate) : ''),
      taxPercent: x.taxPercent || (info?.taxPercent != null ? String(info.taxPercent) : ''),
      quantity: x.quantity || (info?.remainingBillableQty ? String(info.remainingBillableQty) : ''),
    } : x));
  };

  const validateCreate = () => {
    const errs: Record<string, string> = {};
    if (!form.supplierId) errs.supplierId = 'Select a supplier.';
    if (form.invoiceDate && form.dueDate && form.dueDate < form.invoiceDate) errs.dueDate = 'Due date cannot be before the invoice date.';
    lines.forEach((l, idx) => {
      const touched = l.productId || l.quantity || l.rate || l.taxPercent;
      if (!touched) return;
      if (!l.productId) errs[`line-${idx}-product`] = 'Product is required.';
      if (!(Number(l.quantity) > 0)) errs[`line-${idx}-qty`] = 'Quantity must be greater than 0.';
      if (l.rate === '' || Number(l.rate) < 0) errs[`line-${idx}-rate`] = 'Rate is required.';
      if (l.taxPercent !== '' && (Number(l.taxPercent) < 0 || Number(l.taxPercent) > 100)) errs[`line-${idx}-tax`] = 'Tax must be between 0 and 100.';
    });
    if (!lines.some((l) => l.productId && Number(l.quantity) > 0 && l.rate !== '')) errs.lines = 'Add at least one line with product, quantity and rate.';
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const create = async () => {
    if (loadingOptions || optionsError || saving) return;
    if (!reportDateInputs(createDateScope.current)) return;
    if (!validateCreate()) return;
    setSaving(true); setMessage('');
    try {
      const res = await fetch('/api/supplier-invoices', {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          ...(editing ? { id: editing.id, draftVersion: editing.draftVersion } : {}),
          grnId: form.grnId || undefined,
          invoiceDate: form.invoiceDate || undefined,
          dueDate: form.dueDate || undefined,
          items: lines.filter((l) => l.productId && Number(l.quantity) > 0 && l.rate !== '')
            .map((l) => ({
              id: l.id, hsn: l.hsn, productId: l.productId, quantity: Number(l.quantity), rate: Number(l.rate),
              taxPercent: l.taxPercent === '' ? undefined : Number(l.taxPercent),
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? (editing ? 'Update failed' : 'Create failed')); return; }
      let uploadNote = '';
      if (!editing && invoiceFile && form.grnId) {
        const fd = new FormData();
        fd.append('file', invoiceFile);
        fd.append('category', 'SUPPLIER_INVOICE');
        fd.append('invoiceId', data.id);
        const up = await fetch(`/api/grn/${form.grnId}/attachments`, { method: 'POST', body: fd });
        if (!up.ok) {
          const ue = await up.json().catch(() => ({}));
          uploadNote = ` · document upload failed: ${ue.error ?? up.status}`;
        }
      }
      setMessage(`${editing ? 'Updated' : 'Created'} ${data.docNo} · total ₹${Number(data.totalAmount).toLocaleString('en-IN')}${uploadNote}`);
      setShowCreate(false);
      setEditing(null);
      setFormErrors({});
      setLines([{ ...EMPTY_DRAFT_LINE }]);
      setForm({ ...EMPTY_INVOICE_FORM });
      setInvoiceFile(null);
      fetchRows();
      openDetail(data.id);
    } catch { setMessage('Could not save the invoice. Reload the invoice before retrying to avoid a duplicate.'); } finally { setSaving(false); }
  };

  const subtotalDraft = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.rate) || 0), 0);
  const selectedTaxRate = taxRates.find((t) => t.id === form.taxProfileId);
  const taxDraft = lines.reduce((s, l) => {
    const base = (Number(l.quantity) || 0) * (Number(l.rate) || 0);
    const pct = l.taxPercent === '' ? Number(selectedTaxRate?.ratePercent ?? 0) : (Number(l.taxPercent) || 0);
    return s + base * pct / 100;
  }, 0);
  const totalDraft = subtotalDraft + taxDraft;
  const pages = Math.max(1, Math.ceil(total / 20));
  const totalInvoices = Object.values(statusCounts).reduce((sum, n) => sum + Number(n || 0), 0);
  const stats = [
    { key: '', label: 'Total invoices', value: totalInvoices, color: 'text-gray-900 dark:text-slate-100' },
    { key: 'DRAFT', label: 'Draft', value: statusCounts.DRAFT ?? 0, color: 'text-gray-600 dark:text-slate-300' },
    { key: 'SUBMITTED', label: 'Submitted', value: statusCounts.SUBMITTED ?? 0, color: 'text-yellow-600 dark:text-yellow-400' },
    { key: 'APPROVED', label: 'Approved', value: statusCounts.APPROVED ?? 0, color: 'text-green-600 dark:text-green-400' },
    { key: 'PAID', label: 'Paid', value: statusCounts.PAID ?? 0, color: 'text-emerald-600 dark:text-emerald-400' },
  ];

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Supplier Invoices</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Track supplier bills with PO-GRN-Invoice matching (financial only - no stock effect)</p>
        </div>
        {canDo('po', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Invoice
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {stats.map((s) => (
          <button
            key={s.key || 'all'}
            type="button"
            onClick={() => { setStatus(s.key); setPage(1); }}
            className={`text-left rounded-xl border p-4 transition-colors ${
              status === s.key
                ? 'border-blue-500 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-900/20'
                : 'border-gray-200 bg-white hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/60'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">{s.label}</p>
            <p className={`mt-2 text-2xl font-bold ${s.color}`}>{s.value}</p>
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-52 max-w-xl">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search invoice, supplier bill or supplier..."
            className={`${input} w-full pl-9`}
          />
        </div>
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={input}>
          <option value="">All statuses</option>
          {['DRAFT', 'SUBMITTED', 'APPROVED', 'PAID', 'REJECTED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={projectFilter} onChange={(e) => { setProjectFilter(e.target.value); setPage(1); }} className={input} aria-label="Filter by project">
          <option value="">All projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {(status || search || projectFilter) && (
          <button onClick={() => { setStatus(''); setSearch(''); setProjectFilter(''); setPage(1); }} className="text-xs font-semibold text-blue-600 hover:underline">
            Clear filters
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Invoice</th>
                <th className="px-4 py-2.5">Supplier bill no</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">Project</th>
                <th className="px-4 py-2.5 text-center">Items</th>
                <th className="px-4 py-2.5">Docs</th>
                <th className="px-4 py-2.5 text-center">Total</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">No supplier invoices yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.invoiceNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{projects.find((p) => p.id === r.projectId)?.name ?? 'Central / unassigned'}</td>
                    <td className="px-4 py-2.5 text-center">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{Number(r.attachmentCount ?? 0) > 0 ? <span className="inline-flex items-center gap-1 text-blue-600"><FiPaperclip className="w-3.5 h-3.5" />{r.attachmentCount}</span> : <span className="text-gray-400">—</span>}</td>
                    <td className="px-4 py-2.5 text-center font-semibold text-gray-800 dark:text-slate-200">₹{Number(r.totalAmount).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
                    <td className="px-4 py-2.5 text-center">
                      <button onClick={(e) => { e.stopPropagation(); openDetail(r.id); }} className="text-blue-600 hover:text-blue-800" title="View invoice" aria-label="View invoice"><FiEye className="w-4 h-4" /></button>
                    </td>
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
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" style={overlayStyle} onClick={closeCreate}>
          <div ref={createDateScope} className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">{editing ? `Edit Draft ${editing.docNo}` : 'New Supplier Invoice'}</h2>
              <button onClick={closeCreate} disabled={saving} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700" aria-label="Close"><FiX /></button>
            </div>
            {loadingOptions ? (
              <div role="status" aria-live="polite" className="px-5 py-10 text-center text-sm text-gray-600 dark:text-slate-300">
                Loading invoice options…
              </div>
            ) : optionsError ? (
              <div className="px-5 py-6 space-y-3">
                <p role="alert" className="text-sm text-red-600 dark:text-red-300">{optionsError} The invoice has not been saved.</p>
                <button type="button" onClick={() => loadOptions(editing ?? undefined)} className="px-3 py-2 text-sm font-semibold rounded-lg border border-gray-300 dark:border-slate-600">Retry loading options</button>
              </div>
            ) : (
            <div className="px-5 py-4 space-y-4">
              {unavailableOptions.length > 0 && (
                <p role="status" className="text-sm text-amber-800 dark:text-amber-200">Some option lists are not available to your role: {unavailableOptions.join(', ')}. Saved selections are retained.</p>
              )}
              <FormSection title="Invoice details">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <FormSelect label="Supplier" required disabled={Boolean(editing?.grnId)} value={form.supplierId} error={form.supplierId ? undefined : formErrors.supplierId}
                    onChange={(e) => setForm({ ...form, supplierId: e.target.value, grnId: '', poId: '' })}>
                    <option value="">Select supplier…</option>
                    {editing && form.supplierId && !suppliers.some((s) => s.id === form.supplierId) && <option value={form.supplierId}>{editing.supplierName ?? 'Saved supplier'}</option>}
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </FormSelect>
                  <FormInput label="Supplier Invoice Number" placeholder="e.g. 54322"
                    helper="The bill number printed on the supplier's invoice."
                    value={form.invoiceNo} onChange={(e) => setForm({ ...form, invoiceNo: e.target.value })} />
                  <FormInput label="Remarks" placeholder="Optional note"
                    value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
                  <FormDatePicker label="Invoice Date" helper="DD/MM/YYYY · date printed on the supplier invoice"
                    max={form.dueDate || undefined}
                    value={form.invoiceDate} onValueChange={(iso) => setForm({ ...form, invoiceDate: iso })} />
                  <FormDatePicker label="Payment Due Date" helper="DD/MM/YYYY · cannot be before the invoice date"
                    min={form.invoiceDate || undefined} error={formErrors.dueDate}
                    value={form.dueDate} onValueChange={(iso) => setForm({ ...form, dueDate: iso })} />
                  <FormSelect label="Linked GRN" disabled={Boolean(editing)} value={form.grnId} onChange={(e) => onGrnChange(e.target.value)}
                    helper={editing ? 'Saved GRN links are retained on draft edits.' : form.supplierId ? 'Only posted GRNs of the selected supplier are listed. Selecting a GRN prefills billable lines.' : 'Select a supplier first to narrow the GRN list.'}>
                    <option value="">No GRN linked</option>
                    {editing && form.grnId && !grns.some((g) => g.id === form.grnId && (!form.supplierId || g.supplierId === form.supplierId)) && <option value={form.grnId}>{editing.matchResult.grnDocNo ?? 'Saved GRN'}</option>}
                    {grns.filter((g) => !form.supplierId || g.supplierId === form.supplierId).map((g) => (
                      <option key={g.id} value={g.id}>{g.mrnNo ?? g.docNo}{g.supplierName ? ` · ${g.supplierName}` : ''}</option>
                    ))}
                  </FormSelect>
                  <FormSelect label="Linked Purchase Order" disabled={Boolean(editing?.grnId)} value={form.poId} onChange={(e) => onPoChange(e.target.value)}
                    helper="Approved or issued POs of the selected supplier. Defaults from the linked GRN. Unapproved PO rates are never used for matching.">
                    <option value="">No purchase order linked</option>
                    {editing && form.poId && !pos.some((p) => p.id === form.poId && (!form.supplierId || p.supplierId === form.supplierId)) && <option value={form.poId}>{editing.matchResult.poDocNo ?? 'Saved purchase order'}</option>}
                    {pos.filter((p) => !form.supplierId || p.supplierId === form.supplierId).map((p) => (
                      <option key={p.id} value={p.id}>{p.docNo}{p.supplierName ? ` · ${p.supplierName}` : ''} ({p.status})</option>
                    ))}
                  </FormSelect>
                  <FormSelect label="GST Slab" value={form.taxProfileId} onChange={(e) => setForm({ ...form, taxProfileId: e.target.value })}
                    helper="From Tax Configuration. CGST+SGST/UTGST or IGST is decided by the supplier vs company place of supply - never both.">
                    <option value="">No GST slab (line GST %)…</option>
                    {editing && form.taxProfileId && !taxRates.some((t) => t.id === form.taxProfileId) && <option value={form.taxProfileId}>Saved selection (not in list)</option>}
                    {taxRates.map((t) => <option key={t.id} value={t.id}>{t.name} ({Number(t.ratePercent)}%)</option>)}
                  </FormSelect>
                  <FormSelect label="Payment Terms" value={form.paymentTermsId} onChange={(e) => setForm({ ...form, paymentTermsId: e.target.value })}
                    helper="Due date is derived from the term's basis date when the due date is left empty.">
                    <option value="">No payment terms</option>
                    {editing && form.paymentTermsId && !terms.some((t) => t.id === form.paymentTermsId) && <option value={form.paymentTermsId}>Saved selection (not in list)</option>}
                    {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </FormSelect>
                  {!editing && <div className="sm:col-span-2 lg:col-span-3">
                    <FormFileUpload label="Invoice Attachment" accept=".pdf,.jpg,.jpeg,.png,.webp" disabled={!form.grnId}
                      helper={form.grnId ? `PDF or image, max ${MAX_UPLOAD_MB} MB; larger photos are reduced. Stored with this invoice.` : 'Link a GRN to attach the invoice document.'}
                      file={invoiceFile} onFile={async (file) => {
                        try { setInvoiceFile(file ? await prepareUpload(file) : null); }
                        catch (err) { setInvoiceFile(null); setMessage((err as Error).message); }
                      }} />
                  </div>}
                </div>
              </FormSection>

              <FormSection title="Classification" description="Inherited from the linked GRN; explicit values win. Project, department, work location and cost centre must stay consistent.">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <FormSelect label="Project" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                    <option value="">Inherit / none</option>
                    {editing && form.projectId && !projects.some((p) => p.id === form.projectId) && <option value={form.projectId}>Saved selection (not in list)</option>}
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </FormSelect>
                  <FormSelect label="Department" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                    <option value="">Inherit / none</option>
                    {editing && form.departmentId && !departments.some((d) => d.id === form.departmentId) && <option value={form.departmentId}>Saved selection (not in list)</option>}
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </FormSelect>
                  <FormSelect label="Work Location" value={form.workLocationId} onChange={(e) => setForm({ ...form, workLocationId: e.target.value })}>
                    <option value="">Inherit / none</option>
                    {editing && form.workLocationId && !workLocations.some((w) => w.id === form.workLocationId) && <option value={form.workLocationId}>Saved selection (not in list)</option>}
                    {workLocations.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </FormSelect>
                  <FormSelect label="Cost Centre" value={form.costCentreId} onChange={(e) => setForm({ ...form, costCentreId: e.target.value })}>
                    <option value="">Inherit / none</option>
                    {editing && form.costCentreId && !costCentres.some((c) => c.id === form.costCentreId) && <option value={form.costCentreId}>Saved selection (not in list)</option>}
                    {costCentres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </FormSelect>
                </div>
              </FormSection>

              {grnLinesInfo && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-200">
                  <p>
                    GRN {grnLinesInfo.grn.docNo} · {grnLinesInfo.po ? <>PO {grnLinesInfo.po.docNo} ({grnLinesInfo.po.status}{grnLinesInfo.po.approved ? '' : ' · rate not approved'})</> : 'No purchase order linked'}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span>{grnLinesInfo.lines.filter((l) => l.remainingBillableQty > 0).length} billable product(s) remaining.</span>
                    {!editing && <button type="button" onClick={() => applyGrnLines(grnLinesInfo)} className="rounded border border-blue-300 px-2 py-0.5 font-semibold hover:bg-blue-100 dark:border-blue-400/30 dark:hover:bg-blue-500/20">Prefill from GRN</button>}
                  </div>
                </div>
              )}

              {editing && <p className="text-xs text-gray-600 dark:text-slate-300">Existing line records and document attachments are retained. To remove a saved line or change the GRN, cancel this draft and create a replacement.</p>}
              <FormSection title="Line items" description="Product, quantity and rate are required. Rates default to the approved PO rate when the product exists on the linked GRN.">
                <div className="overflow-x-auto">
                  <div className="min-w-[640px] space-y-2">
                    <div className="grid grid-cols-[1fr_90px_110px_80px_100px_28px] gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                      <span>Product *</span><span>Quantity *</span><span>Unit Rate (₹) *</span><span>GST %</span><span className="text-right">Line Total (₹)</span><span />
                    </div>
                    {lines.map((l, idx) => {
                      const lineAmount = (Number(l.quantity) || 0) * (Number(l.rate) || 0);
                      return (
                        <div key={idx} className="grid grid-cols-[1fr_90px_110px_80px_100px_28px] items-start gap-2">
                          <div className="min-w-0">
                            <select aria-label={`Product for line ${idx + 1} (required)`} value={l.productId} onChange={(e) => onLineProduct(idx, e.target.value)} className={`${input} w-full`}>
                              <option value="">Select product…</option>
                              {editing && l.productId && !products.some((p) => p.id === l.productId) && <option value={l.productId}>{l.productName || "Saved product"}</option>}
                              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                            {formErrors[`line-${idx}-product`] && <p role="alert" className="mt-0.5 text-[11px] text-red-500">{formErrors[`line-${idx}-product`]}</p>}
                          </div>
                          <div>
                            <input aria-label={`Quantity for line ${idx + 1} (required)`} type="number" min="0.0001" step="any" placeholder="Qty" value={l.quantity}
                              onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} className={`${input} w-full`} />
                            {formErrors[`line-${idx}-qty`] && <p role="alert" className="mt-0.5 text-[11px] text-red-500">{formErrors[`line-${idx}-qty`]}</p>}
                          </div>
                          <div>
                            <input aria-label={`Unit rate for line ${idx + 1} (required)`} type="number" min="0" step="any" placeholder="Rate" value={l.rate}
                              onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, rate: e.target.value } : x))} className={`${input} w-full`} />
                            {formErrors[`line-${idx}-rate`] && <p role="alert" className="mt-0.5 text-[11px] text-red-500">{formErrors[`line-${idx}-rate`]}</p>}
                          </div>
                          <div>
                            <input aria-label={`GST percent for line ${idx + 1}`} type="number" min="0" max="100" step="any" placeholder="GST %" value={l.taxPercent}
                              onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, taxPercent: e.target.value } : x))} className={`${input} w-full`} />
                            {formErrors[`line-${idx}-tax`] && <p role="alert" className="mt-0.5 text-[11px] text-red-500">{formErrors[`line-${idx}-tax`]}</p>}
                          </div>
                          <div className="pt-2 text-right text-sm tabular-nums text-gray-700 dark:text-slate-300">{lineAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</div>
                          <button disabled={Boolean(editing && l.id)} title={editing && l.id ? "Saved lines are retained" : undefined} onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="p-1.5 text-gray-400 hover:text-red-500 rounded" aria-label={`Remove line ${idx + 1}`}><FiX /></button>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button onClick={() => setLines([...lines, { productId: '', productName: '', quantity: '', rate: '', taxPercent: '' }])}
                    className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">+ Add line</button>
                  {formErrors.lines && !lines.some((l) => l.productId && Number(l.quantity) > 0 && l.rate !== '') && <p className="text-xs text-red-500">{formErrors.lines}</p>}
                </div>
                <div className="flex flex-col items-end gap-0.5 border-t border-gray-100 pt-2 text-sm dark:border-slate-700">
                  <p className="text-gray-500 dark:text-slate-400">Subtotal: <span className="font-medium text-gray-800 dark:text-slate-200">₹{subtotalDraft.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span></p>
                  <p className="text-gray-500 dark:text-slate-400">GST amount: <span className="font-medium text-gray-800 dark:text-slate-200">₹{taxDraft.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span></p>
                  <p className="font-semibold text-gray-800 dark:text-slate-200">Total Amount Including GST (₹): ₹{totalDraft.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                </div>
              </FormSection>
            </div>
            )}
            <div className="sticky bottom-0 bg-white dark:bg-slate-800 px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex flex-wrap items-center justify-end gap-2">
              {message && <p role="alert" className="mr-auto min-w-0 text-sm text-red-600 dark:text-red-300">{message}</p>}
              <button onClick={closeCreate} disabled={saving} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || loadingOptions || Boolean(optionsError)} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : editing ? 'Save changes' : 'Create Invoice'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (() => {
        const m = detail.matchResult;
        const badge = matchBadge(m ?? null);
        const hasRateDiff = Boolean(m?.lines.some((l) => l.flags.includes('RATE_DIFF')));
        const unresolvedTax = Boolean(m?.blockers.some((b) => b.code === 'GST_UNRESOLVED'));
        const paymentBlocked = !m?.ok || detail.paymentBlockReason !== null;
        return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-2 sm:p-4" style={overlayStyle} onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-[1600px] h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            {/* Sticky header */}
            <div className="shrink-0 border-b border-gray-200 dark:border-slate-700 px-4 sm:px-5 py-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="flex flex-wrap items-center gap-2 font-bold text-gray-800 dark:text-slate-100">
                    {detail.docNo}
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${TONE[badge.tone]}`}>{badge.label}</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'}{detail.invoiceNo ? ` · Supplier invoice ${detail.invoiceNo}` : ''}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {detail.status === 'DRAFT' && canDo('po', 'edit') && (
                    <>
                    {detail.createdBy === user?.id && detail.draftVersion && <button type="button" onClick={editSelectedDraft} disabled={acting !== null || cancelOpen}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-blue-300 text-blue-700 dark:border-blue-400/50 dark:text-blue-200 rounded-lg disabled:opacity-50">
                      Edit draft
                    </button>}
                    <button type="button" onClick={() => { setCancelOpen(true); setCancelReason(''); setCancelError(''); }} disabled={acting !== null || cancelOpen}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-red-300 text-red-700 dark:border-red-500/50 dark:text-red-300 rounded-lg disabled:opacity-50">
                      Cancel draft
                    </button>
                    <button onClick={() => act('submit')} disabled={acting !== null || unresolvedTax || cancelOpen} title={unresolvedTax ? 'Correct unresolved GST before submission' : 'Submit invoice'}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg disabled:opacity-50">
                      {acting === 'submit' ? 'Submitting…' : 'Submit'}
                    </button>
                    </>
                  )}
                  {detail.status === 'SUBMITTED' && canDo('po', 'approve') && (detail.createdBy === user?.id ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-700 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-300" title="Maker-checker: the invoice creator cannot approve or reject their own invoice.">
                      <FiAlertTriangle className="h-4 w-4 shrink-0" />
                      Awaiting another approver - self-approval is not allowed
                    </span>
                  ) : (
                    <>
                      <button onClick={() => act('approve')} disabled={acting !== null || !m?.ok} title={m?.ok ? 'Approve invoice' : 'Matching must pass before approval'}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg disabled:opacity-40 disabled:cursor-not-allowed">
                        {acting === 'approve' ? 'Approving…' : 'Approve'}
                      </button>
                      <button onClick={() => { setRejectOpen(true); setRejectError(''); }} disabled={acting !== null}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg disabled:opacity-50">
                        Reject
                      </button>
                    </>
                  ))}
                  {detail.status === 'APPROVED' && canDo('po', 'approve') && (
                    <span className="flex items-center gap-2">
                      <input aria-label="Payment reference" placeholder="Payment reference" disabled={paymentBlocked} value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} className={`${input} py-1 w-44`} />
                      <button onClick={() => act('mark-paid')} disabled={paymentBlocked || !paymentRef.trim() || acting !== null} title={detail.paymentBlockReason ?? 'Payment requires a matched invoice and eligible payable'} className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg disabled:opacity-50">Mark paid</button>
                    </span>
                  )}
                  <button onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700" aria-label="Close"><FiX /></button>
                </div>
              </div>
              {detail.status === 'APPROVED' && paymentBlocked && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-300">{detail.paymentBlockReason ?? 'Payment blocked: invoice matching or payable eligibility is not verified.'}</p>}
              {message && <p className="mt-2 rounded-lg bg-gray-50 px-3 py-1.5 text-sm text-gray-700 dark:bg-slate-700/50 dark:text-slate-200">{message}</p>}
            </div>

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
              {cancelOpen && detail.status === 'DRAFT' && (
                <section aria-labelledby="cancel-draft-heading" className="rounded-xl border border-red-300 bg-red-50 p-4 dark:border-red-500/40 dark:bg-red-950/30">
                  <h3 id="cancel-draft-heading" className="font-semibold text-gray-900 dark:text-slate-100">Cancel {detail.docNo}?</h3>
                  <p className="mt-1 text-sm text-gray-700 dark:text-slate-300">This is permanent. The invoice number, lines and attachments will be retained, and the reason recorded in the audit log.</p>
                  <label htmlFor="invoice-cancellation-reason" className="mt-3 block text-sm font-medium text-gray-800 dark:text-slate-200">Cancellation reason</label>
                  <textarea id="invoice-cancellation-reason" value={cancelReason} onChange={(e) => { setCancelReason(e.target.value); setCancelError(''); }}
                    rows={3} maxLength={1000} required autoFocus className={`${input} mt-1 w-full`} disabled={acting !== null} />
                  {cancelError && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{cancelError}</p>}
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => { setCancelOpen(false); setCancelError(''); }} disabled={acting !== null} className="rounded-lg border border-gray-300 dark:border-slate-500 px-3 py-2 text-sm font-semibold">Keep draft</button>
                    <button type="button" onClick={() => act('cancel', { comment: cancelReason })} disabled={cancelReason.trim().length < 3 || acting !== null}
                      className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{acting === 'cancel' ? 'Cancelling…' : 'Confirm cancellation'}</button>
                  </div>
                </section>
              )}
              {detail.status === 'CANCELLED' && (
                <p className="rounded-lg border border-gray-300 bg-gray-50 p-3 text-sm text-gray-800 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100">
                  <strong>Cancelled draft.</strong>{detail.cancellationReason ? ` Reason: ${detail.cancellationReason}` : ' This invoice is retained for audit history.'}
                </p>
              )}
              {/* Invoice identity */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
                <div><p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Internal Invoice No</p><p className="mt-0.5 font-semibold text-gray-800 dark:text-slate-200">{detail.docNo}</p></div>
                <div><p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Supplier Name</p><p className="mt-0.5 text-gray-800 dark:text-slate-200">{detail.supplierName ?? '—'}</p></div>
                <div><p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Supplier Invoice No</p><p className="mt-0.5 text-gray-800 dark:text-slate-200">{detail.invoiceNo ?? '—'}</p></div>
                <div><p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Invoice Date</p><p className="mt-0.5 text-gray-800 dark:text-slate-200">{fmtDate(detail.invoiceDate)}</p></div>
                <div><p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Payment Due Date</p><p className="mt-0.5 text-gray-800 dark:text-slate-200">{fmtDate(detail.dueDate)}</p></div>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Linked Purchase Order</p>
                  {detail.poId && canView('po') ? (
                    <Link href="/po" className="mt-0.5 inline-block font-medium text-blue-600 hover:underline dark:text-blue-400" title="Open purchase orders">{m?.poDocNo ?? detail.poId}</Link>
                  ) : <p className="mt-0.5 text-gray-800 dark:text-slate-200">Purchase Order Not Linked</p>}
                  {m?.poStatus && <p className="text-[11px] text-gray-400">{m.poStatus}{m.poApproved ? '' : ' · rate not approved'}</p>}
                </div>
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Linked GRN</p>
                  {detail.grnId && canView('grn') ? (
                    <Link href="/grn" className="mt-0.5 inline-block font-medium text-blue-600 hover:underline dark:text-blue-400" title="Open goods receipt notes">{m?.grnDocNo ?? detail.grnId}</Link>
                  ) : <p className="mt-0.5 text-gray-800 dark:text-slate-200">GRN Not Linked</p>}
                  {m?.grnStatus && <p className="text-[11px] text-gray-400">{m.grnStatus}</p>}
                </div>
                <div><p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Invoice Status</p><p className="mt-0.5 text-gray-800 dark:text-slate-200">{detail.status}</p></div>
                <div><p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Matching Status</p><p className={`mt-0.5 font-semibold ${badge.tone === 'good' ? 'text-green-600' : badge.tone === 'warn' ? 'text-amber-600' : 'text-red-600'}`}>{badge.label}</p></div>
              </div>

              {/* Classification & remarks */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-gray-100 p-3 text-sm sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-700">
                <div><p className="text-[10px] uppercase text-gray-400">Project</p><p className="mt-0.5 font-medium text-gray-800 dark:text-slate-200">{projects.find((p) => p.id === detail.projectId)?.name ?? 'Unassigned'}</p></div>
                <div><p className="text-[10px] uppercase text-gray-400">Department</p><p className="mt-0.5 font-medium text-gray-800 dark:text-slate-200">{departments.find((d) => d.id === detail.departmentId)?.name ?? '—'}</p></div>
                <div><p className="text-[10px] uppercase text-gray-400">Work Location</p><p className="mt-0.5 font-medium text-gray-800 dark:text-slate-200">{workLocations.find((w) => w.id === detail.workLocationId)?.name ?? '—'}</p></div>
                <div><p className="text-[10px] uppercase text-gray-400">Cost Centre</p><p className="mt-0.5 font-medium text-gray-800 dark:text-slate-200">{costCentres.find((c) => c.id === detail.costCentreId)?.name ?? '—'}</p></div>
                <div><p className="text-[10px] uppercase text-gray-400">Remarks</p><p className="mt-0.5 font-medium text-gray-800 dark:text-slate-200 break-words">{detail.remarks || '—'}</p></div>
              </div>

              {/* Totals */}
              <div className="grid grid-cols-3 gap-3 rounded-xl border border-gray-100 p-3 text-sm dark:border-slate-700">
                <div><p className="text-[10px] uppercase text-gray-400">Subtotal (₹)</p><p className="font-semibold text-gray-800 dark:text-slate-200">₹{Number(detail.subtotal).toLocaleString('en-IN')}</p></div>
                <div><p className="text-[10px] uppercase text-gray-400">GST Amount (₹)</p><p className="font-semibold text-gray-800 dark:text-slate-200">₹{Number(detail.taxAmount).toLocaleString('en-IN')}</p></div>
                <div><p className="text-[10px] uppercase text-gray-400">Total Including GST (₹)</p><p className="font-semibold text-gray-800 dark:text-slate-200">₹{Number(detail.totalAmount).toLocaleString('en-IN')}</p></div>
              </div>

              {/* Invoice lines */}
              <div className="overflow-x-auto rounded-xl border border-gray-100 dark:border-slate-700">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-slate-700/60 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2 text-left">Product Name</th>
                      <th className="px-3 py-2 text-center">Unit of Measurement</th>
                      <th className="px-3 py-2 text-center">Current Invoice Quantity</th>
                      <th className="px-3 py-2 text-center">Supplier Invoice Rate (₹)</th>
                      <th className="px-3 py-2 text-center">GST (%)</th>
                      <th className="px-3 py-2 text-center">Line Total (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                    {detail.items.map((i) => (
                      <tr key={i.id}>
                        <td className="px-3 py-2 text-gray-700 dark:text-slate-300">{i.productName}</td>
                        <td className="px-3 py-2 text-center">{i.unit || '—'}</td>
                        <td className="px-3 py-2 text-center">{Number(i.quantity)}</td>
                        <td className="px-3 py-2 text-center">{Number(i.rate).toFixed(2)}</td>
                        <td className="px-3 py-2 text-center">{i.taxPercent == null ? '—' : Number(i.taxPercent)}</td>
                        <td className="px-3 py-2 text-center">{Number(i.amount).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* 3-way matching */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-slate-200">PO-GRN-Invoice 3-Way Matching</h3>
                  <span className="text-xs text-gray-400">Remaining billable = GRN accepted − returns − previously invoiced</span>
                </div>

                {m && (
                  <div className={`rounded-xl border px-4 py-3 ${m.ok ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-400/20 dark:bg-emerald-500/10' : 'border-red-200 bg-red-50 dark:border-red-400/20 dark:bg-red-500/10'}`}>
                    <p className={`flex items-center gap-2 text-sm font-semibold ${m.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
                      {m.ok ? <FiCheckCircle /> : <FiAlertTriangle />} {m.ok ? '3-Way Match Passed' : 'Normal approval is blocked'}
                    </p>
                    {!m.ok && (
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-red-700 dark:text-red-300">
                        {m.blockers.filter((b, i, arr) => arr.findIndex((x) => x.code === b.code && x.message === b.message) === i).map((b, i) => <li key={`${b.code}-${i}`}>{b.message}</li>)}
                      </ul>
                    )}
                    {m.warnings.length > 0 && (
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-amber-700 dark:text-amber-300">
                        {m.warnings.map((w, i) => <li key={`${w.code}-${i}`}>{w.message}</li>)}
                      </ul>
                    )}
                  </div>
                )}

                {hasRateDiff && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-400/20 dark:bg-amber-500/10">
                    <p className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300"><FiAlertTriangle /> Price mismatch - normal approval is blocked</p>
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">The supplier&apos;s invoice rate is never changed. A separately authorized approver can accept the variance with a recorded reason, or the PO can be amended.</p>
                    {['DRAFT', 'SUBMITTED'].includes(detail.status) && canDo('po', 'approve') && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input value={varianceReason} onChange={(e) => setVarianceReason(e.target.value)} aria-label="Reason for price variance approval"
                          placeholder="Reason for accepting the price variance" className={`${input} min-w-52 flex-1`} />
                        <button onClick={approveVariance} disabled={acting !== null}
                          className="px-3 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg disabled:opacity-50">
                          {acting === 'approve-variance' ? 'Approving…' : 'Approve price variance'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {m?.priceVarianceApproved && (
                  <p className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"><FiCheckCircle /> A price variance approval is recorded for this invoice.</p>
                )}

                <div className="overflow-x-auto rounded-xl border border-gray-100 dark:border-slate-700">
                  <table className="w-full min-w-[1100px] text-sm">
                    <thead className="text-[11px] text-gray-500 dark:text-slate-400">
                      <tr className="bg-gray-50 dark:bg-slate-700/60">
                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left">Product Name</th>
                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left">UoM</th>
                        <th colSpan={7} className="whitespace-nowrap border-l border-gray-200 px-3 py-2 text-center dark:border-slate-600">Quantities</th>
                        <th colSpan={3} className="whitespace-nowrap border-l border-gray-200 px-3 py-2 text-center dark:border-slate-600">Rates (₹)</th>
                        <th rowSpan={2} className="whitespace-nowrap px-3 py-2 text-left">Matching Status</th>
                      </tr>
                      <tr className="bg-gray-50 dark:bg-slate-700/60">
                        {['PO Quantity', 'GRN Received Quantity', 'GRN Accepted Quantity', 'Previously Invoiced Quantity', 'Available Quantity for Billing', 'Current Invoice Quantity', 'Remaining Quantity After Invoice'].map((h) => (
                          <th key={h} className="whitespace-nowrap px-3 py-2 text-center font-medium">{h}</th>
                        ))}
                        <th className="whitespace-nowrap border-l border-gray-200 px-3 py-2 text-center font-medium dark:border-slate-600">Approved Purchase Order Rate</th>
                        <th className="whitespace-nowrap px-3 py-2 text-center font-medium">Supplier Invoice Rate</th>
                        <th className="whitespace-nowrap px-3 py-2 text-center font-medium">Rate Difference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                      {(m?.lines ?? []).map((l) => {
                        const remainingAfter = (l.remainingBillableQty ?? 0) - l.invoiceQty;
                        const rateBad = l.flags.includes('RATE_DIFF');
                        const qtyBad = l.flags.includes('QTY_OVER_GRN');
                        return (
                          <tr key={l.productId}>
                            <td className="px-3 py-2 text-gray-700 dark:text-slate-300">{l.productName}</td>
                            <td className="px-3 py-2 text-gray-600 dark:text-slate-400">{l.unit ?? '—'}</td>
                            <td className="px-3 py-2 text-center">{l.poOrderedQty ?? <span className="text-gray-400">Not linked</span>}</td>
                            <td className="px-3 py-2 text-center">{l.grnReceivedQty ?? <span className="text-gray-400">Not linked</span>}</td>
                            <td className="px-3 py-2 text-center">{l.grnAcceptedQty ?? <span className="text-gray-400">Not linked</span>}</td>
                            <td className="px-3 py-2 text-center">{l.previouslyInvoicedQty ?? '—'}</td>
                            <td className="px-3 py-2 text-center font-medium">{l.remainingBillableQty ?? '—'}</td>
                            <td className="px-3 py-2 text-center">{l.invoiceQty}</td>
                            <td className={`px-3 py-2 text-center font-medium ${remainingAfter < 0 ? 'text-red-600' : ''}`}>{remainingAfter}</td>
                            <td className="px-3 py-2 text-center">{l.poRate ?? <span className="text-gray-400">Not available</span>}</td>
                            <td className="px-3 py-2 text-center">{l.invoiceRate.toFixed(2)}</td>
                            <td className={`px-3 py-2 text-center font-medium ${rateBad ? 'text-red-600' : l.rateVariance ? 'text-amber-600' : ''}`}>{l.rateVariance ?? '—'}</td>
                            <td className="px-3 py-2">
                              {l.flags.length === 0
                                ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-600"><FiCheckCircle /> OK</span>
                                : <span className="flex flex-wrap gap-1">
                                    {l.flags.map((f) => <span key={f} className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${FLAG_STYLES[f] ?? (f.includes('APPROVED') ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300')}`}>{f.replace(/_/g, ' ')}</span>)}
                                    {qtyBad && <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">QTY OVER</span>}
                                  </span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Documents */}
              <DocumentUploader
                title="Supporting Documents"
                documents={invoiceDocs}
                canEdit={canDo('po', 'edit') && detail.status === 'DRAFT'}
                canDelete={canDo('po', 'delete') && detail.status === 'DRAFT'}
                category={docCategory}
                onCategoryChange={setDocCategory}
                categories={[{value:'SUPPLIER_INVOICE',label:'Supplier Invoice'},{value:'DELIVERY_CHALLAN',label:'Delivery Challan'},{value:'PO_COPY',label:'PO Copy'},{value:'PAYMENT_PROOF',label:'Payment Proof'},{value:'OTHER',label:'Other'}]}
                onUpload={uploadInvoiceDocs}
                onDelete={deleteInvoiceDoc}
                uploading={docUploading}
                busyId={docBusyId}
              />
              {detail.grnId && (
                <div className="border-t border-gray-200 dark:border-slate-700 pt-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-2 flex items-center gap-1.5">
                    <FiPaperclip /> Invoice Documents ({detailAttachments.length})
                  </h3>
                  {detailAttachments.length === 0 ? (
                    <p className="text-sm text-gray-400">No invoice documents attached to this invoice.</p>
                  ) : (
                    <ul className="space-y-1">
                      {detailAttachments.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-2 text-sm bg-gray-50 dark:bg-slate-700/50 rounded-lg px-3 py-1.5">
                          <span className="truncate min-w-0">
                            {a.fileName}
                            <span className="block text-[10px] text-gray-400">{(a.sizeBytes / 1024).toFixed(0)} KB{a.uploadedByName ? ` · ${a.uploadedByName}` : ''}</span>
                          </span>
                          <span className="flex items-center gap-3 shrink-0">
                            <a href={`/api/files/${a.storedPath}`} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800" title="View" aria-label="View"><FiEye className="w-4 h-4" /></a>
                            <a href={`/api/files/${a.storedPath}`} download={a.fileName} className="text-blue-600 hover:text-blue-800" title="Download" aria-label="Download"><FiDownload className="w-4 h-4" /></a>
                            {detail.status !== 'CANCELLED' && canDo('grn', 'delete') && (
                              <button onClick={() => deleteGrnDoc(a.id)} disabled={grnDocBusyId === a.id}
                                className="text-red-600 hover:text-red-800 disabled:opacity-50" title="Delete" aria-label="Delete">
                                <FiTrash2 className="w-4 h-4" />
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {grnDocError && <p className="text-xs text-red-600 mt-1">{grnDocError}</p>}
                </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {rejectOpen && detail && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" style={overlayStyle} onClick={() => !acting && setRejectOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-800" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-gray-900 dark:text-slate-100">Reject {detail.docNo}</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">A reason is mandatory. It is recorded with the approval history and shown to the creator.</p>
            <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={3} aria-label="Rejection reason"
              placeholder="e.g. Rate differs from the approved PO rate; recheck the supplier bill."
              className="mt-3 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100" />
            {rejectError && <p role="alert" className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">{rejectError}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setRejectOpen(false)} disabled={acting === 'reject'} className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700 dark:bg-slate-700 dark:text-slate-200">Cancel</button>
              <button onClick={() => act('reject', { comment: rejectReason })} disabled={rejectReason.trim().length < 3 || acting === 'reject'}
                className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                {acting === 'reject' ? 'Rejecting…' : 'Reject invoice'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}