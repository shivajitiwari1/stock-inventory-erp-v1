'use client';
import { MAX_UPLOAD_MB, prepareUpload } from '@/lib/prepareUpload';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';
import DocumentUploader, { type DocItem } from '@/components/DocumentUploader';
import GstSlabSelect from '@/components/GstSlabSelect';
import { useAuth } from '@/components/AuthContext';
import { useProject } from '@/components/ProjectContext';
import { isDmrMaker } from '@/lib/dmrApproval';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { printHtmlDocument } from '@/lib/printDocument';
import { isDmrExcelImportEnabled } from '@/lib/dmrImportAccess';
import {
  FiSearch, FiX, FiChevronLeft, FiChevronRight, FiFileText, FiPlus, FiUpload,
  FiDownload, FiPrinter, FiEdit2, FiTrash2, FiEye,
} from 'react-icons/fi';

/* ── Types ──────────────────────────────────────────────────────────────── */

interface DmrEntryRow {
  id: string; docNo: string; projectName: string; warehouseName: string;
  mrnNo: string | null; grnNo: string | null; supplierName: string | null;
  materialReceiptDate: string; entrySource: string; status: string;
  itemCount: number; attachmentCount: number; firstMaterialName: string | null;
  totalQty: string; firstUom: string | null; rate: string | null;
  taxAmount: string; totalAmount: string;
  [key: string]: unknown;
}

interface DmrItem {
  id?: string; lineNo?: number; productId: string | null; productCode: string | null;
  materialName: string; description: string | null; category: string | null;
  qty: string; uom: string; rate: string;
  discountPercent: string | null; discountAmount: string | number;
  taxPercent: string | null; taxAmount?: string | number; totalAmount?: string | number;
  remarks: string | null;
}

interface DmrDetail extends DmrEntryRow {
  storeEntryNo: string | null; entryDate: string | null; mrnDate: string | null;
  grnId: string | null; poId: string | null; poNo: string | null;
  gateEntryNo: string | null; billNo: string | null; billDate: string | null;
  challanNo: string | null; challanDate: string | null; vehicleNo: string | null;
  receivedBy: string | null; inspectedBy: string | null; department: string | null;
  remarks: string | null; subtotal: string; discountAmount: string; taxableAmount: string;
  freightAmount: string; createdByName: string | null; rejectionReason: string | null;
  supplierId: string | null;
  createdBy?: string | null; updatedBy?: string | null; submittedBy?: string | null;
  items: DmrItem[]; documents: DocItem[];
  history: Array<{ id: string; action: string; userName: string | null; timestamp: string; details: string | null }>;
}

interface ImportedRow {
  id: string; rowNumber: number; legacyMrnNo: string | null;
  receiptDateRaw: string | null; receiptDateParsed: string | null;
  vehicleRaw: string | null; gateEntryNo: string | null; challanNo: string | null;
  billNo: string | null; vendorRaw: string | null; descriptionRaw: string | null;
  billingName: string | null; materialName: string | null; measurement: string | null;
  unitRaw: string | null; qty: string | null; rate: string | null; amount: string | null;
  taxPercent: string | null; gstAmount: string | null; cgstAmount: string | null;
  freightAmount: string | null; billAmount: string | null; remarkRaw: string | null;
  validationStatus: string; issueCodes: string | null;
}

interface LookupOpt { id: string; name: string; [k: string]: unknown }

interface ItemDraft {
  productId: string; materialName: string; description: string; category: string;
  qty: string; uom: string; rate: string; discountPercent: string; taxPercent: string; remarks: string;
}

const emptyItem = (): ItemDraft => ({
  productId: '', materialName: '', description: '', category: '', qty: '', uom: '', rate: '', discountPercent: '', taxPercent: '', remarks: '',
});

const inputCls = 'w-full h-10 px-3 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500';
const labelCls = 'block text-xs font-semibold text-gray-600 dark:text-slate-300 mb-1';
const sectionTitle = 'text-sm font-bold text-gray-800 dark:text-slate-100';

function Field({ label, className = '', error, children }: { label: string; className?: string; error?: ReactNode; children: ReactNode }) {
  return <div className={`min-w-0 ${className}`}><label className="block"><span className={labelCls}>{label}</span>{children}</label>{error}</div>;
}
const PAGE_SIZE = 25;

const ENTRY_STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-200 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};
const IMPORT_STATUS_STYLES: Record<string, string> = {
  VALID: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  WARNING: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  ERROR: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  PENDING: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
};

/** Client-side mirror for display only — the server recomputes authoritatively. */
function calcLine(l: ItemDraft) {
  const qty = parseFloat(l.qty) || 0;
  const rate = parseFloat(l.rate) || 0;
  const gross = Math.round(qty * rate * 100) / 100;
  const discPct = parseFloat(l.discountPercent) || 0;
  const discount = Math.round(gross * discPct) / 100;
  const taxable = gross - discount;
  const tax = Math.round(taxable * (parseFloat(l.taxPercent) || 0)) / 100;
  return { gross, discount, taxable, tax, total: taxable + tax };
}

const money = (v: unknown) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
};
const fmtDate = (v: unknown) => (v ? String(v).slice(0, 10) : '—');

/* ── Page ───────────────────────────────────────────────────────────────── */

export default function DmrRegisterPage() {
  const { canDo, user } = useAuth();
  const { selectedProjectId } = useProject();
  const [tab, setTab] = useState<'entries' | 'imported'>('entries');
  const [modules, setModules] = useState<string[]>([]);

  useEffect(() => {
    ;(async () => {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      const data = await res.json();
      if (data.modules) setModules(data.modules as string[]);
    })();
  }, []);

  /* Manual entries */
  const [rows, setRows] = useState<DmrEntryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [projectIdOverride, setProjectId] = useState<string | null>(null);
  const projectId = projectIdOverride ?? selectedProjectId;
  const [warehouseId, setWarehouseId] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [materialFilter, setMaterialFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  /* Lookups */
  const [projects, setProjects] = useState<LookupOpt[]>([]);
  const [warehouses, setWarehouses] = useState<LookupOpt[]>([]);
  const [products, setProducts] = useState<LookupOpt[]>([]);
  const [suppliers, setSuppliers] = useState<LookupOpt[]>([]);
  const [uoms, setUoms] = useState<LookupOpt[]>([]);
  const [departments, setDepartments] = useState<LookupOpt[]>([]);
  const [grns, setGrns] = useState<LookupOpt[]>([]);
  const [pos, setPos] = useState<LookupOpt[]>([]);
  const [gateEntries, setGateEntries] = useState<LookupOpt[]>([]);

  /* Form + detail */
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DmrDetail | null>(null);
  const [documents, setDocuments] = useState<DocItem[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [acting, setActing] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [docCategory, setDocCategory] = useState('SUPPLIER_INVOICE');
  const [docUploading, setDocUploading] = useState(false);
  const [docBusyId, setDocBusyId] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);

  const emptyForm = () => ({
    projectId: '', warehouseId: '', storeEntryNo: '',
    entryDate: new Date().toISOString().slice(0, 10),
    mrnNo: '', mrnDate: '', grnId: '', poId: '',
    materialReceiptDate: new Date().toISOString().slice(0, 10),
    gateEntryId: '', gateEntryNo: '',
    supplierId: '', supplierName: '', billNo: '', billDate: '',
    challanNo: '', challanDate: '', vehicleNo: '',
    receivedBy: '', inspectedBy: '', department: '', remarks: '', freightAmount: '',
  });
  const [form, setForm] = useState(emptyForm());
  const [lines, setLines] = useState<ItemDraft[]>([emptyItem()]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  /* Imported history */
  const [importedRows, setImportedRows] = useState<ImportedRow[]>([]);
  const [importedTotal, setImportedTotal] = useState(0);
  const [importedPage, setImportedPage] = useState(1);
  const [importedDetail, setImportedDetail] = useState<ImportedRow | null>(null);

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (search.trim()) sp.set('search', search.trim());
      if (status) sp.set('status', status);
      if (source) sp.set('source', source);
      if (projectId) sp.set('projectId', projectId);
      if (warehouseId) sp.set('warehouseId', warehouseId);
      if (supplierFilter.trim()) sp.set('supplier', supplierFilter.trim());
      if (materialFilter.trim()) sp.set('material', materialFilter.trim());
      if (dateFrom) sp.set('dateFrom', dateFrom);
      if (dateTo) sp.set('dateTo', dateTo);
      const res = await fetch(`/api/dmr/entries?${sp}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch {
      setRows([]);
      setTotal(0);
      setError('Could not load DMR entries. Check your access and try again.');
    } finally {
      setLoading(false);
    }
  }, [page, search, status, source, projectId, warehouseId, supplierFilter, materialFilter, dateFrom, dateTo]);

  useEffect(() => {
    const t = setTimeout(fetchEntries, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [fetchEntries, search]);

  useEffect(() => {
    if (tab !== 'imported') return;
    let cancelled = false;
    (async () => {
      try {
        const sp = new URLSearchParams({ page: String(importedPage), pageSize: String(PAGE_SIZE) });
        // Use the same DMR register endpoint as dashboard/summary to keep counts aligned.
        let res = await fetch(`/api/dmr?${sp}`);
        let data = await res.json().catch(() => ({}));
        if (!res.ok) {
          // Fallback to rows endpoint for compatibility.
          res = await fetch(`/api/dmr/rows?${sp}`);
          data = await res.json().catch(() => ({}));
        }
        if (cancelled) return;
        if (!res.ok) {
          console.error('Failed to load imported DMR rows', res.status, data);
          setImportedRows([]);
          setImportedTotal(0);
          return;
        }
        setImportedRows(data.rows ?? []);
        setImportedTotal(data.total ?? 0);
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load imported DMR rows', err);
          setImportedRows([]);
          setImportedTotal(0);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [tab, importedPage]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const load = async (type: string) => {
        const r = await fetch(`/api/dmr/lookup?type=${type}`).catch(() => null);
        if (!r || !r.ok || cancelled) return [] as LookupOpt[];
        const d = await r.json().catch(() => []);
        return Array.isArray(d) ? d : [];
      };
      const [pj, wh, pr, su, uo, de, gr, po, ge] = await Promise.all([
        load('projects'), load('warehouses'), load('products'), load('suppliers'),
        load('uoms'), load('departments'), load('grns'), load('pos'), load('gateEntries'),
      ]);
      if (cancelled) return;
      setProjects(pj); setWarehouses(wh); setProducts(pr); setSuppliers(su);
      setUoms(uo); setDepartments(de); setGrns(gr); setPos(po); setGateEntries(ge);
    })();
    return () => { cancelled = true; };
  }, []);

  const withPageReset = (setter: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setter(e.target.value);
    setPage(1);
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const importedPages = Math.max(1, Math.ceil(importedTotal / PAGE_SIZE));
  const filteredWarehouses = useMemo(() => {
    if (!form.projectId) return warehouses;
    return warehouses.filter((w) => !w.projectId || String(w.projectId) === form.projectId || Number(w.shared ?? 0) === 1);
  }, [warehouses, form.projectId]);
  const lineTotals = useMemo(() => lines.map(calcLine), [lines]);
  const formTotals = useMemo(() => lineTotals.reduce(
    (a, l) => ({
      gross: a.gross + l.gross, discount: a.discount + l.discount,
      taxable: a.taxable + l.taxable, tax: a.tax + l.tax, total: a.total + l.total,
    }),
    { gross: 0, discount: 0, taxable: 0, tax: 0, total: 0 },
  ), [lineTotals]);

  /* ── Form helpers ─────────────────────────────────────────────────────── */

  const billTotal = formTotals.total + (parseFloat(form.freightAmount) || 0);
  const openCreate = () => {
    setEditingId(null);
    const f = emptyForm();
    if (projects.length === 1) f.projectId = String(projects[0].id);
    const def = projects.find((p) => Number(p.isDefault ?? 0) === 1) || (projects.length === 1 ? projects[0] : null);
    if (def) f.projectId = String(def.id);
    setForm(f);
    setLines([emptyItem()]);
    setFieldErrors({});
    setFormError('');
    setPendingFiles([]);
    setShowForm(true);
  };

  const openEdit = async (id: string) => {
    const res = await fetch(`/api/dmr/entries/${id}`);
    if (!res.ok) { setError('Could not open this entry for editing.'); return; }
    const d: DmrDetail = await res.json();
    setEditingId(id);
    setForm({
      projectId: String(d.projectId ?? ''), warehouseId: String(d.warehouseId ?? ''),
      storeEntryNo: d.storeEntryNo ?? '', entryDate: fmtDate(d.entryDate) === '—' ? '' : fmtDate(d.entryDate),
      mrnNo: d.mrnNo ?? '', mrnDate: d.mrnDate ? fmtDate(d.mrnDate) : '',
      grnId: d.grnId ?? '', poId: d.poId ?? '',
      materialReceiptDate: fmtDate(d.materialReceiptDate) === '—' ? '' : fmtDate(d.materialReceiptDate),
      gateEntryId: '', gateEntryNo: d.gateEntryNo ?? '',
      supplierId: d.supplierId ?? '', supplierName: d.supplierName ?? '',
      billNo: d.billNo ?? '', billDate: d.billDate ? fmtDate(d.billDate) : '',
      challanNo: d.challanNo ?? '', challanDate: d.challanDate ? fmtDate(d.challanDate) : '',
      vehicleNo: d.vehicleNo ?? '', receivedBy: d.receivedBy ?? '', inspectedBy: d.inspectedBy ?? '',
      department: d.department ?? '', remarks: d.remarks ?? '',
      freightAmount: d.freightAmount && Number(d.freightAmount) !== 0 ? String(d.freightAmount) : '',
    });
    setLines(d.items.length ? d.items.map((i) => ({
      productId: i.productId ?? '', materialName: i.materialName ?? '',
      description: i.description ?? '', category: i.category ?? '',
      qty: String(i.qty ?? ''), uom: i.uom ?? '', rate: String(i.rate ?? ''),
      discountPercent: i.discountPercent ? String(i.discountPercent) : '',
      taxPercent: i.taxPercent ? String(i.taxPercent) : '', remarks: i.remarks ?? '',
    })) : [emptyItem()]);
    setDetail(d);
    setDocuments(d.documents ?? []);
    setFieldErrors({});
    setFormError('');
    setPendingFiles([]);
    setShowForm(true);
  };

  const loadDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/dmr/entries/${id}`);
      if (!res.ok) throw new Error('load failed');
      const d: DmrDetail = await res.json();
      setDetail(d);
      setDocuments(d.documents ?? []);
    } catch {
      setError('Could not load this DMR entry.');
    } finally {
      setDetailLoading(false);
    }
  };

  // Snapshot files before clearing the input: React may run a deferred state
  // updater after this handler returns, when e.target.files is already empty.
  const [fileError, setFileError] = useState('');
  const queuePendingFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    setFileError('');
    for (const file of files) {
      try { const ready = await prepareUpload(file); setPendingFiles((p) => [...p, ready]); }
      catch (err) { setFileError((err as Error).message); }
    }
  };

  const uploadDocs = async (files: File[], category: string) => {
    const targetId = detail && !showForm ? detail.id : editingId || detail?.id;
    if (!targetId) return;
    setDocUploading(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('entityType', 'dmr');
        fd.append('entityId', targetId);
        fd.append('category', category);
        fd.append('file', file);
        const res = await fetch('/api/documents', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Upload failed for ${file.name}`);
      }
      await loadDetail(targetId);
    } finally {
      setDocUploading(false);
    }
  };

  const deleteDoc = async (docId: string) => {
    setDocBusyId(docId);
    try {
      const res = await fetch(`/api/documents?id=${encodeURIComponent(docId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setNotice('Document deleted.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setDocBusyId(null);
    }
  };

  const applyGrn = async (grnId: string) => {
    setForm((f) => ({ ...f, grnId }));
    if (!grnId) return;
    const res = await fetch(`/api/dmr/lookup?type=grnDetail&id=${encodeURIComponent(grnId)}`);
    if (!res.ok) return;
    const g = await res.json();
    setForm((f) => ({
      ...f, grnId,
      mrnNo: g.mrnNo ?? f.mrnNo, mrnDate: g.mrnDate ? fmtDate(g.mrnDate) : f.mrnDate,
      poId: g.poId ?? f.poId,
      supplierId: g.supplierId ?? f.supplierId, supplierName: g.supplierName ?? f.supplierName,
      billNo: g.billNo ?? f.billNo, billDate: g.billDate ? fmtDate(g.billDate) : f.billDate,
      challanNo: g.challanNo ?? f.challanNo, vehicleNo: g.vehicleNo ?? f.vehicleNo,
      receivedBy: g.receivedBy ?? f.receivedBy, inspectedBy: g.inspectedBy ?? f.inspectedBy,
      gateEntryNo: g.gateEntryNo ?? f.gateEntryNo,
      warehouseId: g.warehouseId ? String(g.warehouseId) : f.warehouseId,
      projectId: g.projectId ? String(g.projectId) : f.projectId,
      materialReceiptDate: g.receiptDate ? fmtDate(g.receiptDate) : f.materialReceiptDate,
      storeEntryNo: g.storeEntryNo ?? f.storeEntryNo,
    }));
    const items = Array.isArray(g.items) ? g.items : [];
    if (items.length) {
      setLines(items.map((i: Record<string, unknown>) => ({
        productId: i.productId ? String(i.productId) : '',
        materialName: String(i.productName ?? ''),
        description: '', category: '',
        qty: String(i.acceptedQty ?? i.receivedQty ?? ''),
        uom: String(i.unit ?? ''),
        rate: String(i.rate ?? ''),
        discountPercent: '', taxPercent: '', remarks: '',
      })));
    }
  };

  const applyPo = async (poId: string) => {
    setForm((f) => ({ ...f, poId }));
    if (!poId) return;
    const res = await fetch(`/api/dmr/lookup?type=poDetail&id=${encodeURIComponent(poId)}`);
    if (!res.ok) return;
    const po = await res.json();
    setForm((f) => ({
      ...f, poId,
      supplierId: po.supplierId ?? f.supplierId, supplierName: po.supplierName ?? f.supplierName,
      warehouseId: po.warehouseId ? String(po.warehouseId) : f.warehouseId,
      projectId: po.projectId ? String(po.projectId) : f.projectId,
      department: po.department ?? f.department,
    }));
    const items = Array.isArray(po.items) ? po.items : [];
    if (items.length) {
      setLines(items.map((i: Record<string, unknown>) => ({
        productId: i.productId ? String(i.productId) : '',
        materialName: String(i.productName ?? ''),
        description: '', category: '',
        qty: String(i.orderedQty ?? ''),
        uom: String(i.unit ?? ''),
        rate: String(i.rate ?? ''),
        discountPercent: '', taxPercent: String(i.taxPercent ?? ''), remarks: '',
      })));
    }
  };

  const applyGateEntry = async (geId: string) => {
    setForm((f) => ({ ...f, gateEntryId: geId }));
    if (!geId) return;
    const res = await fetch(`/api/dmr/lookup?type=gateEntryDetail&id=${encodeURIComponent(geId)}`);
    if (!res.ok) return;
    const ge = await res.json();
    setForm((f) => ({
      ...f, gateEntryId: geId,
      gateEntryNo: ge.docNo ?? f.gateEntryNo,
      vehicleNo: ge.vehicleNo ?? f.vehicleNo,
      challanNo: ge.challanNo ?? f.challanNo,
      billNo: ge.billNo ?? f.billNo,
      supplierId: ge.supplierId ?? f.supplierId,
      supplierName: ge.supplierName ?? f.supplierName,
      materialReceiptDate: ge.entryDate ? fmtDate(ge.entryDate) : f.materialReceiptDate,
    }));
  };

  const buildPayload = () => ({
    projectId: form.projectId || null,
    warehouseId: form.warehouseId || null,
    storeEntryNo: form.storeEntryNo || null,
    entryDate: form.entryDate || null,
    mrnNo: form.mrnNo || null,
    mrnDate: form.mrnDate || null,
    grnId: form.grnId || null,
    poId: form.poId || null,
    materialReceiptDate: form.materialReceiptDate || null,
    gateEntryNo: form.gateEntryNo || null,
    supplierId: form.supplierId || null,
    supplierName: form.supplierName || null,
    billNo: form.billNo || null,
    billDate: form.billDate || null,
    challanNo: form.challanNo || null,
    challanDate: form.challanDate || null,
    vehicleNo: form.vehicleNo || null,
    receivedBy: form.receivedBy || null,
    inspectedBy: form.inspectedBy || null,
    department: form.department || null,
    remarks: form.remarks || null,
    freightAmount: form.freightAmount || 0,
    items: lines.map((l) => ({
      ...(l.productId ? { productId: l.productId } : {}),
      materialName: l.materialName, description: l.description || null,
      category: l.category || null, qty: l.qty, uom: l.uom, rate: l.rate,
      discountPercent: l.discountPercent || null, taxPercent: l.taxPercent || null,
      remarks: l.remarks || null,
    })),
  });

  const saveForm = async (submit: boolean) => {
    setSaving(true);
    setFormError('');
    setFieldErrors({});
    try {
      const payload = buildPayload();
      const res = editingId
        ? await fetch(`/api/dmr/entries/${editingId}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
        : await fetch('/api/dmr/entries', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, submit }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        throw new Error(data.error || 'Save failed');
      }
      const savedId = editingId || data.id;

      // Upload locally-queued attachments only after the record exists.
      if (pendingFiles.length && savedId) {
        for (const file of pendingFiles) {
          const fd = new FormData();
          fd.append('entityType', 'dmr');
          fd.append('entityId', savedId);
          fd.append('category', docCategory);
          fd.append('file', file);
          const up = await fetch('/api/documents', { method: 'POST', body: fd });
          if (!up.ok) {
            const ud = await up.json().catch(() => ({}));
            throw new Error(ud.error || `Attachment upload failed for ${file.name}`);
          }
        }
      }
      setPendingFiles([]);
      setShowForm(false);
      setNotice(editingId ? 'DMR entry updated.' : `DMR entry ${data.docNo ?? ''} created.`);
      setPage(1);
      await fetchEntries();
      if (savedId) await loadDetail(savedId);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  /* ── Actions ──────────────────────────────────────────────────────────── */

  const act = async (action: string) => {
    if (!detail) return;
    if (action === 'reject' && !rejectReason.trim()) { setError('A rejection reason is required.'); return; }
    if (action === 'delete' && !window.confirm(`Delete draft DMR ${detail.docNo}? This cannot be undone.`)) return;
    if (action === 'cancel' && !window.confirm(`Cancel DMR ${detail.docNo}?`)) return;
    setActing(action);
    setError('');
    try {
      if (action === 'delete') {
        const res = await fetch(`/api/dmr/entries/${detail.id}`, { method: 'DELETE' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Delete failed');
        setDetail(null);
        setNotice('Draft DMR entry deleted.');
        await fetchEntries();
        return;
      }
      const res = await fetch(`/api/dmr/entries/${detail.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, reason: action === 'reject' ? rejectReason.trim() : undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Action failed');
      setRejectOpen(false);
      setRejectReason('');
      setNotice(action === 'convert-to-grn' ? `Draft GRN ${data.grnNo} created (not posted).` : `DMR ${detail.docNo} ${data.status}.`);
      await loadDetail(detail.id);
      await fetchEntries();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setActing('');
    }
  };

  const exportAs = (format: 'xlsx' | 'pdf') => {
    const sp = new URLSearchParams({ format });
    if (search.trim()) sp.set('search', search.trim());
    if (status) sp.set('status', status);
    if (source) sp.set('source', source);
    if (projectId) sp.set('projectId', projectId);
    if (warehouseId) sp.set('warehouseId', warehouseId);
    if (supplierFilter.trim()) sp.set('supplier', supplierFilter.trim());
    if (materialFilter.trim()) sp.set('material', materialFilter.trim());
    if (dateFrom) sp.set('dateFrom', dateFrom);
    if (dateTo) sp.set('dateTo', dateTo);
    const a = document.createElement('a');
    a.href = `/api/dmr/export?${sp}`;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const printDetail = () => {
    if (!detail) return;
    
    const esc = (s: unknown) => String(s ?? '—').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    
    // Build print content with professional A4 formatting
    // Only the document details, no sidebar, header, buttons or dashboard content
    const itemRows = detail.items.map((i, idx) =>
      `<tr><td>${idx + 1}</td><td>${esc(i.productCode)}</td><td>${esc(i.materialName)}<br/><small>${esc(i.description)}</small></td><td>${esc(i.category)}</td><td style="text-align:right">${esc(i.qty)}</td><td>${esc(i.uom)}</td><td style="text-align:right">${esc(money(i.rate))}</td><td style="text-align:right">${esc(money(i.discountAmount))}</td><td style="text-align:right">${esc(i.taxPercent ?? '')}</td><td style="text-align:right">${esc(money(i.taxAmount))}</td><td style="text-align:right">${esc(money(i.totalAmount))}</td></tr>`).join('');
    
    const printContent = `
      <html>
        <head>
          <meta charset="UTF-8" />
          <title>${esc(detail.docNo)}</title>
          <style>
            @page {
              size: A4;
              margin: 20mm 15mm 20mm 15mm;
            }
            body {
              font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
              font-size: 10px;
              line-height: 1.2;
              color: #111;
              background: white;
              margin: 0;
              padding: 0;
            }
            .container {
              max-width: 100%;
              padding: 0;
            }
            h1, h2, h3 {
              font-size: 14px;
              font-weight: bold;
              margin: 4px 0;
              color: #111;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 4px 0;
              font-size: 10px;
            }
            th, td {
              border: 1px solid #999;
              padding: 3px 4px;
              vertical-align: top;
            }
            th {
              background: #eee;
              font-weight: bold;
              text-align: left;
              padding: 4px 4px;
            }
            tr:nth-child(even) {
              background: #f9f9f9;
            }
            .text-center { text-align: center; }
            .text-right { text-align: right; }
            .bold { font-weight: bold; }
            .small { font-size: 9px; }
            .margin-bottom-12 { margin-bottom: 12px; }
            .no-print { display: none !important; }
            @media print {
              body { margin: 0; padding: 0; }
              .container { max-width: 100%; }
            }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>Daily Material Register</h1>
            <div style="margin: 8px 0;">
              <b>Doc No.:</b> ${esc(detail.docNo)} &nbsp; <b>Date:</b> ${esc(fmtDate(detail.materialReceiptDate))}
              <br/><b>Project:</b> ${esc(detail.projectName)} &nbsp; <b>Warehouse:</b> ${esc(detail.warehouseName)}
              <br/><b>Status:</b> ${esc(detail.status)}
            </div>
            <table>
              <thead><tr><th>#</th><th>Code</th><th>Material</th><th>Category</th><th>Qty</th><th>UOM</th><th>Rate</th><th>Discount</th><th>Tax %</th><th>Tax Amt</th><th>Total</th></tr></thead>
              <tbody>${itemRows}</tbody>
            </table>
            <p style="text-align:right; margin: 8px 0;">Subtotal: ${esc(money(detail.subtotal))} &nbsp; Discount: ${esc(money(detail.discountAmount))} &nbsp; Taxable: ${esc(money(detail.taxableAmount))} &nbsp; Tax: ${esc(money(detail.taxAmount))} &nbsp; Freight: ${esc(money(detail.freightAmount))} &nbsp; <b>Total: ${esc(money(detail.totalAmount))}</b></p>
            <p><b>Remarks:</b> ${esc(detail.remarks)}</p>
          </div>
        </body>
      </html>
    `;
    
    try {
      printHtmlDocument(`<!DOCTYPE html>${printContent}`);
    } catch {
      setError('Could not open print preview. Please try again.');
    }
  };

  const err = (key: string) => fieldErrors[key]
    ? <p className="text-[11px] text-red-600 mt-1">{fieldErrors[key]}</p>
    : null;

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title flex items-center gap-2">
            <FiFileText className="w-6 h-6" /> DMR Register
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Daily Material Register — manual entries, Excel imports and GRN/MRN-linked receipts (no automatic stock posting)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canDo('dmr', 'add') && (
            <button onClick={openCreate} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-blue-700">
              <FiPlus className="w-4 h-4" /> New DMR Entry
            </button>
          )}
          {isDmrExcelImportEnabled(modules) && canDo('dmr', 'import') && (
            <a href="/dmr/import" className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-slate-600 px-4 py-2.5 text-sm font-semibold text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700">
              <FiUpload className="w-4 h-4" /> Import Excel
            </a>
          )}
          {canDo('dmr', 'export') && (
            <>
              <button onClick={() => exportAs('xlsx')} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-slate-600 px-4 py-2.5 text-sm font-semibold text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700">
                <FiDownload className="w-4 h-4" /> Export Excel
              </button>
              <button onClick={() => exportAs('pdf')} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-slate-600 px-4 py-2.5 text-sm font-semibold text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700">
                <FiPrinter className="w-4 h-4" /> Export PDF
              </button>
              {detail && (
                <button onClick={printDetail} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-slate-600 px-4 py-2.5 text-sm font-semibold text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700">
                  <FiPrinter className="w-4 h-4" /> Print
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300"><span>{error}</span><button onClick={() => { setError(''); void fetchEntries(); }} className="shrink-0 font-semibold underline">Retry</button></div>}
      {notice && <div className="flex items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 dark:border-green-400/25 dark:bg-green-500/10 dark:text-green-300"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')} className="shrink-0"><FiX /></button></div>}

      <div className="flex gap-2">
        <button onClick={() => setTab('entries')} className={`px-4 py-2 rounded-xl text-sm font-semibold ${tab === 'entries' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200'}`}>DMR Entries</button>
        <button onClick={() => setTab('imported')} className={`px-4 py-2 rounded-xl text-sm font-semibold ${tab === 'imported' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200'}`}>Imported History (Excel)</button>
      </div>

      {tab === 'entries' && (
        <>
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-52">
              <label className={labelCls}>Search</label>
              <div className="relative">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input value={search} onChange={withPageReset(setSearch)} placeholder="DMR, MRN, GRN, supplier, bill, challan, material..." className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>
            <div>
              <label className={labelCls}>Project</label>
              <select aria-label="Project" value={projectId} onChange={withPageReset(setProjectId)} className={inputCls}>
                <option value="">All projects</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{String(p.name)}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Warehouse</label>
              <select aria-label="Warehouse" value={warehouseId} onChange={withPageReset(setWarehouseId)} className={inputCls}>
                <option value="">All warehouses</option>
                {warehouses.filter((w) => !projectId || !w.projectId || String(w.projectId) === projectId || Number(w.shared ?? 0) === 1).map((w) => <option key={w.id} value={w.id}>{String(w.name)}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Supplier</label>
              <input aria-label="Supplier filter" value={supplierFilter} onChange={withPageReset(setSupplierFilter)} placeholder="Supplier name" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Material</label>
              <input aria-label="Material filter" value={materialFilter} onChange={withPageReset(setMaterialFilter)} placeholder="Material / code" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Date from</label>
              <input type="date" aria-label="Date from" value={dateFrom} onChange={withPageReset(setDateFrom)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Date to</label>
              <input type="date" aria-label="Date to" value={dateTo} onChange={withPageReset(setDateTo)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Entry Source</label>
              <select aria-label="Source" value={source} onChange={withPageReset(setSource)} className={inputCls}>
                <option value="">All sources</option>
                <option value="MANUAL">Manual</option>
                <option value="GRN_MRN_LINKED">GRN/MRN Linked</option>
                <option value="EXCEL_IMPORT">Excel Import</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <select aria-label="Status" value={status} onChange={withPageReset(setStatus)} className={inputCls}>
                <option value="">All</option>
                <option value="DRAFT">Draft</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
            <span className="text-sm text-gray-500 dark:text-slate-400 ml-auto">{total.toLocaleString()} entries</span>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">DMR Number</th>
                    <th className="px-3 py-2.5">Receipt Date</th>
                    <th className="px-3 py-2.5">Project</th>
                    <th className="px-3 py-2.5">Warehouse</th>
                    <th className="px-3 py-2.5">MRN</th>
                    <th className="px-3 py-2.5">GRN</th>
                    <th className="px-3 py-2.5">Supplier</th>
                    <th className="px-3 py-2.5">Material</th>
                    <th className="px-3 py-2.5 text-center">Qty</th>
                    <th className="px-3 py-2.5">UOM</th>
                    <th className="px-3 py-2.5 text-center">Tax Amt</th>
                    <th className="px-3 py-2.5 text-center">Bill Amount</th>
                    <th className="px-3 py-2.5">Source</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {loading ? (
                    <tr><td colSpan={15} className="px-3 py-10 text-center text-gray-400">Loading…</td></tr>
                  ) : rows.length === 0 ? (
                    <tr><td colSpan={15} className="px-3 py-10 text-center text-gray-400">No DMR entries found. Create one with “New DMR Entry”.</td></tr>
                  ) : rows.map((r) => (
                    <tr key={r.id} className="hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                      <td className="px-3 py-2">
                        <button onClick={() => void loadDetail(r.id)} className="font-medium text-blue-600 dark:text-blue-400 hover:underline">{r.docNo}</button>
                        {Number(r.attachmentCount) > 0 && <span className="ml-2 text-gray-400" title={`${r.attachmentCount} document(s)`}>📎 {r.attachmentCount}</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-gray-600 dark:text-slate-300">{fmtDate(r.materialReceiptDate)}</td>
                      <td className="px-3 py-2 max-w-40 truncate" title={r.projectName}>{r.projectName}</td>
                      <td className="px-3 py-2 max-w-36 truncate" title={r.warehouseName}>{r.warehouseName}</td>
                      <td className="px-3 py-2">{r.mrnNo ?? '—'}</td>
                      <td className="px-3 py-2">{r.grnNo ?? '—'}</td>
                      <td className="px-3 py-2 max-w-44 truncate" title={r.supplierName ?? ''}>{r.supplierName ?? '—'}</td>
                      <td className="px-3 py-2 max-w-52 truncate" title={r.firstMaterialName ?? ''}>{r.firstMaterialName ?? '—'}{Number(r.itemCount) > 1 ? ` (+${Number(r.itemCount) - 1} more)` : ''}</td>
                      <td className="px-3 py-2 text-center">{r.totalQty ?? '—'}</td>
                      <td className="px-3 py-2">{r.firstUom ?? '—'}</td>
                      <td className="px-3 py-2 text-center">{money(r.taxAmount)}</td>
                      <td className="px-3 py-2 text-center font-medium">{money(r.totalAmount)}</td>
                      <td className="px-3 py-2"><span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">{r.entrySource}</span></td>
                      <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${ENTRY_STATUS_STYLES[r.status] ?? ENTRY_STATUS_STYLES.DRAFT}`}>{r.status}</span></td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <button onClick={() => void loadDetail(r.id)} className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline mr-2"><FiEye className="w-3.5 h-3.5" />View</button>
                        {(r.status === 'DRAFT' || r.status === 'REJECTED') && canDo('dmr', 'edit') && (
                          <button onClick={() => void openEdit(r.id)} className="inline-flex items-center gap-1 text-gray-600 dark:text-slate-300 hover:underline"><FiEdit2 className="w-3.5 h-3.5" />Edit</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-slate-700 text-sm text-gray-600 dark:text-slate-300">
              <span>Page {page} of {pages}</span>
              <div className="flex gap-2">
                <button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-2 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-slate-700"><FiChevronLeft className="w-4 h-4" /></button>
                <button aria-label="Next page" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="p-2 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-slate-700"><FiChevronRight className="w-4 h-4" /></button>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'imported' && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-700 flex items-center justify-between">
            <p className="text-sm font-semibold text-gray-800 dark:text-slate-100">Imported History <span className="ml-2 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 dark:bg-purple-500/10 dark:text-purple-300">EXCEL_IMPORT</span></p>
            <a href="/dmr/import" className="text-sm text-blue-600 dark:text-blue-400 hover:underline">Open import &amp; reconciliation</a>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">#</th><th className="px-3 py-2.5">MRN</th><th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Vendor</th><th className="px-3 py-2.5">Material</th>
                  <th className="px-3 py-2.5 text-center">Qty</th><th className="px-3 py-2.5">Unit</th>
                  <th className="px-3 py-2.5 text-center">Rate</th><th className="px-3 py-2.5 text-center">Amount</th>
                  <th className="px-3 py-2.5 text-center">Bill Amt</th><th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                {importedRows.length === 0 ? (
                  <tr><td colSpan={11} className="px-3 py-10 text-center text-gray-400">No imported records</td></tr>
                ) : importedRows.map((r) => (
                  <tr key={r.id} onClick={() => setImportedDetail(r)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-3 py-2 text-gray-400">{r.rowNumber}</td>
                    <td className="px-3 py-2 font-medium text-gray-800 dark:text-slate-200">{r.legacyMrnNo ?? '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-gray-600 dark:text-slate-300">{r.receiptDateParsed ?? r.receiptDateRaw ?? '—'}</td>
                    <td className="px-3 py-2 max-w-40 truncate" title={r.vendorRaw ?? ''}>{r.vendorRaw ?? '—'}</td>
                    <td className="px-3 py-2 max-w-56 truncate" title={r.descriptionRaw ?? ''}>{r.descriptionRaw ?? '—'}</td>
                    <td className="px-3 py-2 text-center">{r.qty ?? '—'}</td>
                    <td className="px-3 py-2">{r.unitRaw ?? '—'}</td>
                    <td className="px-3 py-2 text-center">{money(r.rate)}</td>
                    <td className="px-3 py-2 text-center">{money(r.amount)}</td>
                    <td className="px-3 py-2 text-center font-medium">{money(r.billAmount)}</td>
                    <td className="px-3 py-2"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${IMPORT_STATUS_STYLES[r.validationStatus] ?? IMPORT_STATUS_STYLES.PENDING}`}>{r.validationStatus}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-slate-700 text-sm text-gray-600 dark:text-slate-300">
            <span>{importedTotal.toLocaleString()} imported lines · Page {importedPage} of {importedPages}</span>
            <div className="flex gap-2">
              <button aria-label="Previous page" disabled={importedPage <= 1} onClick={() => setImportedPage((p) => p - 1)} className="p-2 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-slate-700"><FiChevronLeft className="w-4 h-4" /></button>
              <button aria-label="Next page" disabled={importedPage >= importedPages} onClick={() => setImportedPage((p) => p + 1)} className="p-2 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-slate-700"><FiChevronRight className="w-4 h-4" /></button>
            </div>
          </div>
        </div>
      )}

      {/* ── Create / Edit form ─────────────────────────────────────────── */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[70] p-2 pt-16 sm:px-4 lg:py-4 lg:pl-80" onClick={() => !saving && setShowForm(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="dmr-form-title" className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full min-w-0 max-w-6xl max-h-full flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between shrink-0 px-4 sm:px-6 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 id="dmr-form-title" className="text-lg font-bold text-gray-900 dark:text-slate-100">{editingId ? 'Edit DMR Entry' : 'New DMR Entry'}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">Manual entry — no Excel import required. Stock is not posted from DMR.</p>
              </div>
              <button aria-label="Close" onClick={() => !saving && setShowForm(false)} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX className="w-5 h-5" /></button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
              {formError && <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-400/25 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">{formError}</div>}

              <section className="border-t border-gray-200 dark:border-slate-700 pt-5 first:border-t-0 first:pt-0">
                <h3 className="text-sm font-bold text-gray-800 dark:text-slate-100 mb-3">Project and Location</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className={labelCls}>Project Name *</label>
                    <select aria-label="Project" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, warehouseId: '' })} className={inputCls}>
                      <option value="">Select project</option>
                      {projects.map((p) => <option key={p.id} value={p.id}>{String(p.name)}</option>)}
                    </select>
                    {err('projectId')}
                  </div>
                  <div>
                    <label className={labelCls}>Warehouse Name *</label>
                    <select aria-label="Warehouse" value={form.warehouseId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })} className={inputCls}>
                      <option value="">Select warehouse</option>
                      {filteredWarehouses.map((w) => <option key={w.id} value={w.id}>{String(w.name)}</option>)}
                    </select>
                    {err('warehouseId')}
                    {form.projectId && filteredWarehouses.length === 0 && <p className="text-[11px] text-amber-600 mt-1">No warehouses mapped to this project. Create one in Warehouses first.</p>}
                  </div>
                  <div>
                    <label className={labelCls}>Store Entry Number</label>
                    <input value={form.storeEntryNo} onChange={(e) => setForm({ ...form, storeEntryNo: e.target.value })} className={inputCls} placeholder="Store entry no" />
                  </div>
                  <div>
                    <label className={labelCls}>Entry Date</label>
                    <input type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} className={inputCls} />
                    {err('entryDate')}
                  </div>
                </div>
              </section>

              <section className="border-t border-gray-200 dark:border-slate-700 pt-5 first:border-t-0 first:pt-0">
                <h3 className="text-sm font-bold text-gray-800 dark:text-slate-100 mb-3">Receipt Information</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className={labelCls}>DMR Number</label>
                    <input value={editingId ? (detail?.docNo ?? 'Auto-generated on save') : 'Auto-generated on save'} readOnly className={`${inputCls} opacity-60`} />
                  </div>
                  <div>
                    <label className={labelCls}>Link GRN / MRN</label>
                    <select aria-label="GRN" value={form.grnId} onChange={(e) => void applyGrn(e.target.value)} className={inputCls}>
                      <option value="">Not linked</option>
                      {grns.map((g) => <option key={g.id} value={g.id}>{String(g.docNo)}{g.mrnNo ? ` · MRN ${String(g.mrnNo)}` : ''} · {String(g.supplierName ?? '')}</option>)}
                    </select>
                    {err('grnId')}
                  </div>
                  <div>
                    <label className={labelCls}>MRN Number</label>
                    <input value={form.mrnNo} onChange={(e) => setForm({ ...form, mrnNo: e.target.value })} className={inputCls} placeholder="MRN no" />
                  </div>
                  <div>
                    <label className={labelCls}>MRN Date</label>
                    <input type="date" value={form.mrnDate} onChange={(e) => setForm({ ...form, mrnDate: e.target.value })} className={inputCls} />
                    {err('mrnDate')}
                  </div>
                  <div>
                    <label className={labelCls}>Purchase Order Reference</label>
                    <select aria-label="Purchase order" value={form.poId} onChange={(e) => void applyPo(e.target.value)} className={inputCls}>
                      <option value="">Not linked</option>
                      {pos.map((p) => <option key={p.id} value={p.id}>{String(p.docNo)} · {String(p.supplierName ?? '')}</option>)}
                    </select>
                    {err('poId')}
                  </div>
                  <div>
                    <label className={labelCls}>Material Receipt Date *</label>
                    <input type="date" value={form.materialReceiptDate} onChange={(e) => setForm({ ...form, materialReceiptDate: e.target.value })} className={inputCls} />
                    {err('materialReceiptDate')}
                  </div>
                  <div>
                    <label className={labelCls}>Gate Entry Reference</label>
                    <select aria-label="Gate entry" value={form.gateEntryId} onChange={(e) => void applyGateEntry(e.target.value)} className={inputCls}>
                      <option value="">Not linked</option>
                      {gateEntries.map((g) => <option key={g.id} value={g.id}>{String(g.docNo)} · {String(g.supplierName ?? '')}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Gate Entry Number</label>
                    <input value={form.gateEntryNo} onChange={(e) => setForm({ ...form, gateEntryNo: e.target.value })} className={inputCls} placeholder="Gate entry no" />
                  </div>
                </div>
              </section>

              <section className="border-t border-gray-200 dark:border-slate-700 pt-5 first:border-t-0 first:pt-0">
                <h3 className="text-sm font-bold text-gray-800 dark:text-slate-100 mb-3">Supplier Information</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <Field label="Supplier Name *" error={<>{form.supplierId && <p className="mt-1 text-[11px] text-green-700 dark:text-green-400">Linked to supplier master</p>}{err('supplierName')}{err('supplierId')}</>}>
                    <input value={form.supplierName} list="dmr-suppliers" className={inputCls} placeholder="Type or choose a supplier"
                      onChange={(e) => {
                        const match = suppliers.filter((x) => String(x.name).trim().toLowerCase() === e.target.value.trim().toLowerCase());
                        setForm({ ...form, supplierName: e.target.value, supplierId: match.length === 1 ? String(match[0].id) : '' });
                      }} />
                    <datalist id="dmr-suppliers">
                      {suppliers.map((x) => <option key={x.id} value={String(x.name)} />)}
                    </datalist>
                  </Field>
                  <div>
                    <label className={labelCls}>Supplier Bill Number</label>
                    <input value={form.billNo} onChange={(e) => setForm({ ...form, billNo: e.target.value })} className={inputCls} placeholder="Bill no" />
                    {err('billNo')}
                  </div>
                  <div>
                    <label className={labelCls}>Supplier Bill Date</label>
                    <input type="date" value={form.billDate} onChange={(e) => setForm({ ...form, billDate: e.target.value })} className={inputCls} />
                    {err('billDate')}
                  </div>
                  <div>
                    <label className={labelCls}>Vehicle Number</label>
                    <input value={form.vehicleNo} onChange={(e) => setForm({ ...form, vehicleNo: e.target.value })} className={inputCls} placeholder="Vehicle no" />
                  </div>
                  <div>
                    <label className={labelCls}>Delivery Challan Number</label>
                    <input value={form.challanNo} onChange={(e) => setForm({ ...form, challanNo: e.target.value })} className={inputCls} placeholder="Challan no" />
                    {err('challanNo')}
                  </div>
                  <div>
                    <label className={labelCls}>Delivery Challan Date</label>
                    <input type="date" value={form.challanDate} onChange={(e) => setForm({ ...form, challanDate: e.target.value })} className={inputCls} />
                    {err('challanDate')}
                  </div>
                </div>
              </section>

              <section className="border-t border-gray-200 dark:border-slate-700 pt-5 first:border-t-0 first:pt-0">
                <h3 className={`${sectionTitle} mb-3`}>Material Details</h3>
                {err('items')}
                <datalist id="dmr-categories">
                  {[...new Set(products.map((p) => p.category).filter(Boolean))].map((c) => <option key={String(c)} value={String(c)} />)}
                </datalist>
                <datalist id="dmr-uoms">{uoms.map((u) => <option key={String(u.code)} value={String(u.code)} />)}</datalist>
                <ol className="rounded-xl border border-gray-200 dark:border-slate-700 divide-y divide-gray-200 dark:divide-slate-700">
                  {lines.map((l, idx) => {
                    const t = lineTotals[idx];
                    const set = (change: Partial<ItemDraft>) => setLines(lines.map((x, i) => i === idx ? { ...x, ...change } : x));
                    return (
                      <li key={idx} className="p-3 sm:p-4">
                        <div className="grid grid-cols-2 sm:grid-cols-12 gap-3">
                          <Field label="Product" className="col-span-2 sm:col-span-4" error={err(`items[${idx}].productId`)}>
                            <select value={l.productId} className={inputCls} onChange={(e) => {
                              const p = products.find((x) => String(x.id) === e.target.value);
                              set({ productId: e.target.value, ...(p ? { materialName: String(p.name) } : {}), ...(p?.category ? { category: String(p.category) } : {}), ...(p?.unitType ? { uom: String(p.unitType) } : {}) });
                            }}>
                              <option value="">Not in product list</option>
                              {products.map((p) => <option key={p.id} value={p.id}>{String(p.sku ?? '') ? `${String(p.sku)} · ` : ''}{String(p.name)}</option>)}
                            </select>
                          </Field>
                          <Field label="Material name *" className="col-span-2 sm:col-span-5" error={err(`items[${idx}].materialName`)}>
                            <input value={l.materialName} onChange={(e) => set({ materialName: e.target.value })} className={inputCls} placeholder="e.g. OPC 53 cement" />
                          </Field>
                          <div className="col-span-2 sm:col-span-3 flex items-end gap-2">
                            <Field label="Category" className="flex-1">
                              <input value={l.category} onChange={(e) => set({ category: e.target.value })} className={inputCls} placeholder="Category" list="dmr-categories" />
                            </Field>
                            {lines.length > 1 && (
                              <button type="button" onClick={() => setLines(lines.filter((_, i) => i !== idx))} aria-label={`Remove material ${idx + 1}`} title="Remove material"
                                className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg text-gray-500 dark:text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"><FiTrash2 className="w-4 h-4" /></button>
                            )}
                          </div>
                          <Field label="Quantity *" className="sm:col-span-2" error={err(`items[${idx}].qty`)}>
                            <input inputMode="decimal" value={l.qty} onChange={(e) => set({ qty: e.target.value })} className={`${inputCls} text-right tabular-nums`} placeholder="0.00" />
                          </Field>
                          <Field label="Unit *" className="sm:col-span-2" error={err(`items[${idx}].uom`)}>
                            <input value={l.uom} onChange={(e) => set({ uom: e.target.value })} className={inputCls} placeholder="NOS, KG" list="dmr-uoms" />
                          </Field>
                          <Field label="Rate (₹) *" className="sm:col-span-2" error={err(`items[${idx}].rate`)}>
                            <input inputMode="decimal" value={l.rate} onChange={(e) => set({ rate: e.target.value })} className={`${inputCls} text-right tabular-nums`} placeholder="0.00" />
                          </Field>
                          <Field label="Discount %" className="sm:col-span-2" error={err(`items[${idx}].discountPercent`)}>
                            <input inputMode="decimal" value={l.discountPercent} onChange={(e) => set({ discountPercent: e.target.value })} className={`${inputCls} text-right tabular-nums`} placeholder="0" />
                          </Field>
                          <Field label="GST" className="sm:col-span-2" error={err(`items[${idx}].taxPercent`)}>
                            <GstSlabSelect compact label="GST" fieldClassName={inputCls} value={l.taxPercent} onChange={(percent) => set({ taxPercent: percent })} />
                          </Field>
                          <div className="sm:col-span-2 text-right">
                            <p className={labelCls}>Line total</p>
                            <p className="h-10 leading-10 text-sm font-bold tabular-nums text-gray-900 dark:text-slate-100">₹{money(t.total)}</p>
                          </div>
                        </div>
                        <details className="mt-2 group" open={Boolean(l.description || l.remarks) || undefined}>
                          <summary className="inline-block cursor-pointer rounded text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline">Description and remarks</summary>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                            <Field label="Description"><input value={l.description} onChange={(e) => set({ description: e.target.value })} className={inputCls} placeholder="Specification, grade, size" /></Field>
                            <Field label="Remarks"><input value={l.remarks} onChange={(e) => set({ remarks: e.target.value })} className={inputCls} placeholder="Remarks for this material" /></Field>
                          </div>
                        </details>
                      </li>
                    );
                  })}
                </ol>
                <div className="mt-3 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <button type="button" onClick={() => setLines([...lines, emptyItem()])} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-300 dark:border-slate-600 px-4 text-sm font-semibold text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-700"><FiPlus className="w-4 h-4" /> Add material</button>
                  <dl className="w-full sm:w-80 rounded-xl border border-gray-200 dark:border-slate-700 p-4 space-y-2 text-sm text-gray-600 dark:text-slate-300">
                    {([['Subtotal', formTotals.gross], ['Discount', -formTotals.discount], ['Taxable value', formTotals.taxable], ['GST', formTotals.tax]] as const).map(([name, value]) => (
                      <div key={name} className="flex justify-between gap-4"><dt>{name}</dt><dd className="tabular-nums text-gray-900 dark:text-slate-100">{money(value || 0)}</dd></div>
                    ))}
                    <div className="flex items-center justify-between gap-4">
                      <dt><label htmlFor="dmr-freight">Freight</label></dt>
                      <dd className="w-32"><input id="dmr-freight" inputMode="decimal" value={form.freightAmount} onChange={(e) => setForm({ ...form, freightAmount: e.target.value })} className={`${inputCls} text-right tabular-nums`} placeholder="0.00" /></dd>
                    </div>
                    {err('freightAmount')}
                    <div className="flex justify-between gap-4 border-t border-gray-200 dark:border-slate-700 pt-2 font-bold text-gray-900 dark:text-slate-100"><dt>Bill total</dt><dd className="tabular-nums">₹{money(billTotal)}</dd></div>
                  </dl>
                </div>
              </section>

              <section className="border-t border-gray-200 dark:border-slate-700 pt-5 first:border-t-0 first:pt-0">
                <h3 className="text-sm font-bold text-gray-800 dark:text-slate-100 mb-3">Additional Information</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className={labelCls}>Received By</label>
                    <input value={form.receivedBy} onChange={(e) => setForm({ ...form, receivedBy: e.target.value })} className={inputCls} placeholder="Received by" />
                  </div>
                  <div>
                    <label className={labelCls}>Inspected By</label>
                    <input value={form.inspectedBy} onChange={(e) => setForm({ ...form, inspectedBy: e.target.value })} className={inputCls} placeholder="Inspected by (optional)" />
                  </div>
                  <div>
                    <label className={labelCls}>Department</label>
                    <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className={inputCls} placeholder="Department" list="dmr-departments" />
                    <datalist id="dmr-departments">{departments.map((d) => <option key={String(d.code)} value={String(d.name)} />)}</datalist>
                  </div>
                  <div>
                    <label className={labelCls}>Remarks</label>
                    <input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={inputCls} placeholder="Remarks" />
                  </div>
                </div>
              </section>

              <section className="border-t border-gray-200 dark:border-slate-700 pt-5 first:border-t-0 first:pt-0">
                <h3 className="text-sm font-bold text-gray-800 dark:text-slate-100 mb-2">Supporting Documents</h3>
                {editingId ? (
                  <>
                    <DocumentUploader
                      title="Supporting Documents"
                      documents={documents}
                      canEdit={canDo('dmr', 'edit')}
                      canDelete={canDo('dmr', 'delete')}
                      category={docCategory}
                      onCategoryChange={setDocCategory}
                      categories={[{ value: 'SUPPLIER_INVOICE', label: 'Supplier Invoice' }, { value: 'DELIVERY_CHALLAN', label: 'Delivery Challan' }, { value: 'MATERIAL_PHOTO', label: 'Material Photo' }, { value: 'OTHER', label: 'Other' }]}
                      onUpload={uploadDocs}
                      onDelete={deleteDoc}
                      uploading={docUploading}
                      busyId={docBusyId}
                    />
                    {pendingFiles.length > 0 && (
                      <p className="text-xs text-amber-600 mt-2">{pendingFiles.length} file(s) queued — they upload when you save.</p>
                    )}
                  </>
                ) : (
                  <div>
                    <p className="text-[11px] text-gray-400 mb-2">JPG, PNG, WEBP or PDF, up to {MAX_UPLOAD_MB} MB each; larger photos are reduced. Files upload when you save.</p>
                    {fileError && <p role="alert" className="mb-2 text-xs text-red-600 dark:text-red-400">{fileError}</p>}
                    <div className="flex flex-wrap gap-2">
                      <label className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white cursor-pointer">
                        <FiUpload className="w-3.5 h-3.5" /> Upload File
                        <input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf" className="hidden"
                          onChange={queuePendingFiles} />
                      </label>
                      <label className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 cursor-pointer">
                        Capture Photo
                        <input type="file" accept="image/*" capture="environment" className="hidden"
                          onChange={queuePendingFiles} />
                      </label>
                    </div>
                    {pendingFiles.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {pendingFiles.map((f, i) => (
                          <li key={`${f.name}-${i}`} className="text-[11px] text-gray-600 dark:text-slate-300 flex items-center justify-between gap-2 max-w-md">
                            <span className="truncate">{f.name}</span>
                            <button type="button" onClick={() => setPendingFiles(pendingFiles.filter((_, x) => x !== i))} className="text-red-500">Remove</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </section>

            </div>

            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-t border-gray-200 dark:border-slate-700">
              <p className="text-sm text-gray-600 dark:text-slate-300">Bill total <strong className="ml-1 text-base tabular-nums text-gray-900 dark:text-slate-100">₹{money(billTotal)}</strong></p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" disabled={saving} onClick={() => setShowForm(false)} className="h-10 px-4 rounded-lg text-sm font-semibold text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700 disabled:opacity-50">Cancel</button>
                <button type="button" disabled={saving} onClick={() => void saveForm(false)} className={editingId ? 'h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50' : 'h-10 px-4 rounded-lg border border-gray-300 dark:border-slate-600 text-sm font-semibold text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-700 disabled:opacity-50'}>
                  {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Save Draft'}
                </button>
                {!editingId && (
                  <button type="button" disabled={saving} onClick={() => void saveForm(true)} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">Save &amp; Submit</button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Detail modal ─────────────────────────────────────────────────── */}
      {detail && !showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[70] p-4 lg:pl-80 overflow-y-auto" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-slate-700 sticky top-0 bg-white dark:bg-slate-800 rounded-t-2xl z-10">
              <div>
                <h2 className="font-bold text-gray-900 dark:text-slate-100">{detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? '—'}{detail.billNo ? ` · Bill ${detail.billNo}` : ''} · {detail.entrySource}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX className="w-5 h-5" /></button>
            </div>

            <div className="p-6 space-y-5">
              {detailLoading && <p className="text-sm text-gray-400">Loading…</p>}
              {detail.rejectionReason && (
                <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-400/25 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
                  Rejected: {detail.rejectionReason}
                </div>
              )}

              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${ENTRY_STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                {(detail.status === 'DRAFT' || detail.status === 'REJECTED') && canDo('dmr', 'edit') && (
                  <>
                    <button disabled={acting !== ''} onClick={() => void act('submit')} className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg disabled:opacity-50">{acting === 'submit' ? 'Submitting...' : 'Submit'}</button>
                    <button onClick={() => void openEdit(detail.id)} className="px-3 py-1.5 text-xs font-semibold bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200 rounded-lg border border-gray-200 dark:border-slate-600 inline-flex items-center gap-1"><FiEdit2 className="w-3 h-3" /> Edit</button>
                  </>
                )}
                {detail.status === 'SUBMITTED' && user && isDmrMaker(detail, user.id) && (
                  <span className="text-xs text-gray-600 dark:text-slate-300">Awaiting another authorized approver (maker-checker).</span>
                )}
                {detail.status === 'SUBMITTED' && user && !isDmrMaker(detail, user.id) && canDo('dmr', 'approve') && (
                  <>
                    <button disabled={acting !== ''} onClick={() => void act('approve')} className="px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg disabled:opacity-50">{acting === 'approve' ? 'Approving...' : 'Approve'}</button>
                    <button disabled={acting !== ''} onClick={() => setRejectOpen(true)} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg disabled:opacity-50">Reject</button>
                  </>
                )}
                {detail.status === 'APPROVED' && !detail.grnId && canDo('dmr', 'edit') && canDo('grn', 'add') && (
                  <button disabled={acting !== ''} onClick={() => void act('convert-to-grn')} className="px-3 py-1.5 text-xs font-semibold bg-purple-600 text-white rounded-lg disabled:opacity-50">
                    {acting === 'convert-to-grn' ? 'Converting...' : 'Convert to Draft GRN'}
                  </button>
                )}
                {(detail.status === 'DRAFT' || detail.status === 'SUBMITTED') && canDo('dmr', 'delete') && (
                  <button disabled={acting !== ''} onClick={() => void act('cancel')} className="px-3 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg disabled:opacity-50">Cancel Entry</button>
                )}
                {detail.status === 'DRAFT' && canDo('dmr', 'delete') && (
                  <button disabled={acting !== ''} onClick={() => void act('delete')} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg disabled:opacity-50 inline-flex items-center gap-1"><FiTrash2 className="w-3 h-3" /> Delete Draft</button>
                )}
                <button onClick={printDetail} className="px-3 py-1.5 text-xs font-semibold bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200 rounded-lg border border-gray-200 dark:border-slate-600 inline-flex items-center gap-1"><FiPrinter className="w-3 h-3" /> Print</button>
              </div>

              {rejectOpen && (
                <div className="rounded-xl border border-red-200 dark:border-red-400/25 p-4 space-y-2">
                  <label className={labelCls}>Rejection reason *</label>
                  <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={3} className={inputCls} placeholder="Reason is recorded in audit history" />
                  <div className="flex gap-2">
                    <button disabled={acting !== '' || !rejectReason.trim()} onClick={() => void act('reject')} className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold disabled:opacity-50">{acting === 'reject' ? 'Rejecting...' : 'Confirm Reject'}</button>
                    <button onClick={() => setRejectOpen(false)} className="px-4 py-2 rounded-lg bg-gray-100 dark:bg-slate-700 text-sm font-semibold">Back</button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                {([
                  ['Project', detail.projectName], ['Warehouse', detail.warehouseName],
                  ['Store Entry No', detail.storeEntryNo], ['Entry Date', fmtDate(detail.entryDate)],
                  ['MRN No', detail.mrnNo], ['MRN Date', fmtDate(detail.mrnDate)],
                  ['GRN', detail.grnNo], ['PO', detail.poNo],
                  ['Material Receipt Date', fmtDate(detail.materialReceiptDate)],
                  ['Gate Entry', detail.gateEntryNo], ['Supplier', detail.supplierName],
                  ['Bill No', detail.billNo], ['Bill Date', fmtDate(detail.billDate)],
                  ['Challan No', detail.challanNo], ['Challan Date', fmtDate(detail.challanDate)],
                  ['Vehicle', detail.vehicleNo], ['Received By', detail.receivedBy],
                  ['Inspected By', detail.inspectedBy], ['Department', detail.department],
                  ['Created By', detail.createdByName], ['Entry Source', detail.entrySource],
                ] as Array<[string, string | null]>).map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">{label}</p>
                    <p className="text-gray-800 dark:text-slate-200 break-words">{value || '—'}</p>
                  </div>
                ))}
                <div className="col-span-2 md:col-span-3">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Remarks</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.remarks || '—'}</p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-slate-700">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">#</th><th className="px-3 py-2">Code</th><th className="px-3 py-2">Material</th>
                      <th className="px-3 py-2">Category</th><th className="px-3 py-2 text-center">Qty</th><th className="px-3 py-2">UOM</th>
                      <th className="px-3 py-2 text-center">Rate</th><th className="px-3 py-2 text-center">Discount</th>
                      <th className="px-3 py-2 text-center">Tax %</th><th className="px-3 py-2 text-center">Tax Amt</th>
                      <th className="px-3 py-2 text-center">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                    {detail.items.map((i, idx) => (
                      <tr key={i.id ?? idx}>
                        <td className="px-3 py-2">{i.lineNo ?? idx + 1}</td>
                        <td className="px-3 py-2">{i.productCode ?? '—'}</td>
                        <td className="px-3 py-2">{i.materialName}{i.description ? <span className="block text-[11px] text-gray-400">{i.description}</span> : null}</td>
                        <td className="px-3 py-2">{i.category ?? '—'}</td>
                        <td className="px-3 py-2 text-center">{i.qty}</td>
                        <td className="px-3 py-2">{i.uom}</td>
                        <td className="px-3 py-2 text-center">{money(i.rate)}</td>
                        <td className="px-3 py-2 text-center">{money(i.discountAmount)}</td>
                        <td className="px-3 py-2 text-center">{i.taxPercent ?? '—'}</td>
                        <td className="px-3 py-2 text-center">{money(i.taxAmount)}</td>
                        <td className="px-3 py-2 text-center font-medium">{money(i.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-sm text-right text-gray-700 dark:text-slate-200">
                Subtotal: {money(detail.subtotal)} · Discount: {money(detail.discountAmount)} · Taxable: {money(detail.taxableAmount)} · Tax: {money(detail.taxAmount)} · Freight: {money(detail.freightAmount)} · <strong>Total: {money(detail.totalAmount)}</strong>
              </p>

              <DocumentUploader
                title="Supporting Documents"
                documents={documents}
                canEdit={canDo('dmr', 'edit') && (detail.status === 'DRAFT' || detail.status === 'REJECTED')}
                canDelete={canDo('dmr', 'delete') && (detail.status === 'DRAFT' || detail.status === 'REJECTED')}
                category={docCategory}
                onCategoryChange={setDocCategory}
                categories={[{ value: 'SUPPLIER_INVOICE', label: 'Supplier Invoice' }, { value: 'DELIVERY_CHALLAN', label: 'Delivery Challan' }, { value: 'MATERIAL_PHOTO', label: 'Material Photo' }, { value: 'OTHER', label: 'Other' }]}
                onUpload={uploadDocs}
                onDelete={deleteDoc}
                uploading={docUploading}
                busyId={docBusyId}
              />

              {detail.history && detail.history.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-gray-800 dark:text-slate-100 mb-2">Audit History</h3>
                  <ul className="space-y-1 text-xs text-gray-600 dark:text-slate-300">
                    {detail.history.map((h) => (
                      <li key={h.id} className="bg-gray-50 dark:bg-slate-700/40 rounded-lg px-3 py-1.5">
                        <strong>{h.action}</strong> by {h.userName ?? 'User'} · {new Date(h.timestamp).toLocaleString('en-IN')}{h.details ? ` — ${h.details}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Imported row detail ──────────────────────────────────────────── */}
      {importedDetail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setImportedDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700 sticky top-0 bg-white dark:bg-slate-800">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">Imported DMR line #{importedDetail.rowNumber} <span className="text-xs font-semibold text-purple-600 dark:text-purple-300">(EXCEL_IMPORT)</span></h2>
              <button aria-label="Close" onClick={() => setImportedDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX className="w-5 h-5" /></button>
            </div>
            <div className="px-5 py-4 grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
              {([
                ['MRN No', importedDetail.legacyMrnNo], ['Date (raw)', importedDetail.receiptDateRaw], ['Date (parsed)', importedDetail.receiptDateParsed],
                ['Vehicle', importedDetail.vehicleRaw], ['Gate entry', importedDetail.gateEntryNo], ['Challan', importedDetail.challanNo],
                ['Bill No', importedDetail.billNo], ['Vendor', importedDetail.vendorRaw], ['Billing name', importedDetail.billingName],
                ['Material', importedDetail.descriptionRaw], ['Materials name', importedDetail.materialName], ['Measurement', importedDetail.measurement],
                ['Unit', importedDetail.unitRaw], ['Qty', importedDetail.qty], ['Rate', importedDetail.rate],
                ['T. Amount', importedDetail.amount], ['GST %', importedDetail.gstAmount],
                ['CGST', importedDetail.cgstAmount], ['Freight', importedDetail.freightAmount], ['Bill Amount', importedDetail.billAmount],
              ] as Array<[string, string | null]>).map(([label, value]) => (
                <div key={label}>
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">{label}</p>
                  <p className="text-gray-800 dark:text-slate-200 break-words">{value || '—'}</p>
                </div>
              ))}
              <div className="col-span-2 md:col-span-3">
                <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Remark (raw)</p>
                <p className="text-gray-800 dark:text-slate-200">{importedDetail.remarkRaw || '—'}</p>
              </div>
              <div className="col-span-2 md:col-span-3">
                <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Issue codes</p>
                <p className="text-gray-800 dark:text-slate-200">{importedDetail.issueCodes || 'None'}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
