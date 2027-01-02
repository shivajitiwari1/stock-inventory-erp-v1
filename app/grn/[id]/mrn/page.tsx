'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { FiPrinter, FiArrowLeft, FiPaperclip } from 'react-icons/fi';

interface GrnItem {
  id: string; productName: string; unit: string; orderedQty: string; receivedQty: string;
  acceptedQty: string; rejectedQty: string; damagedQty: string; rate: string; remarks: string | null;
}
interface Attachment { id: string; category: string; fileName: string; storedPath: string; mimeType: string }
interface GrnData {
  id: string; docNo: string; mrnNo: string | null; mrnDate: string | null; receiptDate: string | null;
  billNo: string | null; billDate: string | null; challanNo: string | null; vehicleNo: string | null;
  gateEntryNo: string | null; storeEntryNo: string | null; poId: string | null; projectName: string | null;
  projectAddress: string | null; projectSite: string | null; supplierName: string | null; warehouseId: string;
  status: string; remarks: string | null;
  company: { name: string; legalName: string | null; address: string | null; city: string | null; state: string | null; pincode: string | null; gstin: string | null; phone: string | null; email: string | null } | null;
  items: GrnItem[];
}

const fmtDate = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-IN') : '—');
const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function MrnPrintPage() {
  const params = useParams<{ id: string }>();
  const [grn, setGrn] = useState<GrnData | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [warehouseLabel, setWarehouseLabel] = useState<string | null>(null);
  const [poDocNo, setPoDocNo] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!params?.id) return;
    Promise.all([
      fetch(`/api/grn/${params.id}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      fetch(`/api/grn/${params.id}/attachments`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ])
      .then(([g, a]) => { setGrn(g); setAttachments(Array.isArray(a) ? a : []); })
      .catch(() => setError('Receipt could not be loaded.'));
  }, [params?.id]);

  // Resolve master-data references to readable names for the printed note.
  useEffect(() => {
    if (!grn) return;
    let cancelled = false;
    fetch('/api/warehouses')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (cancelled) return;
        const w = (Array.isArray(list) ? list : []).find((x: { id: string }) => x.id === grn.warehouseId) as { name?: string; status?: string } | undefined;
        setWarehouseLabel(w
          ? `${w.name ?? 'Unnamed warehouse'}${w.status && w.status !== 'ACTIVE' ? ' (archived)' : ''}`
          : 'Unavailable (archived or removed)');
      })
      .catch(() => { if (!cancelled) setWarehouseLabel('Unavailable'); });
    if (grn.poId) {
      fetch(`/api/po/${grn.poId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((po) => { if (!cancelled && po?.docNo) setPoDocNo(po.docNo); })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, [grn]);

  if (error) return <p className="p-8 text-red-600">{error}</p>;
  if (!grn) return <p className="p-8 text-gray-400">Loading…</p>;

  const rows = grn.items.map((i) => {
    const qty = Number(i.acceptedQty) || 0;
    const rate = Number(i.rate) || 0;
    return { ...i, qty, rate, amount: qty * rate };
  });
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const company = grn.company;

  const field = (label: string, value: string | null) => (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-gray-500">{label}</p>
      <p className="text-xs font-medium">{value || '—'}</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-200 dark:bg-slate-900 print:min-h-0 print:bg-white">
      <div className="print:hidden sticky top-0 z-10 bg-white dark:bg-slate-800 border-b border-gray-300 dark:border-slate-700 px-4 py-3 flex items-center justify-between">
        <a href="/grn" className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-300 hover:text-blue-600"><FiArrowLeft /> Back to Goods Receipts</a>
        <button onClick={() => window.print()} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
          <FiPrinter /> Print / Save as PDF
        </button>
      </div>

      <div className="mx-auto my-6 bg-white text-gray-900 shadow-xl print:shadow-none print:my-0 w-[210mm] max-w-full min-h-[297mm] p-[12mm] erp-print-doc print:w-full print:min-h-0 print:p-0">
        <div className="flex justify-between items-start border-b-2 border-gray-800 pb-3">
          <div>
            <h1 className="text-xl font-bold">{company?.legalName || company?.name || 'SSB Group'}</h1>
            {company?.address && <p className="text-xs text-gray-600 max-w-64">{company.address}</p>}
            <p className="text-xs text-gray-600">{[company?.city, company?.state, company?.pincode].filter(Boolean).join(', ')}</p>
            <p className="text-xs text-gray-600">
              {company?.gstin ? `GSTIN: ${company.gstin}` : ''}{company?.phone ? ` · ${company.phone}` : ''}
            </p>
          </div>
          <div className="text-right">
            <h2 className="text-lg font-bold tracking-wide">MATERIAL RECEIVED NOTE</h2>
            <p className="text-sm font-semibold">{grn.mrnNo ?? grn.docNo}</p>
            <p className="text-xs text-gray-600">MRN Date: {fmtDate(grn.mrnDate ?? grn.receiptDate)}</p>
            <p className="text-xs text-gray-600">GRN Ref: {grn.docNo} · {grn.status.replace(/_/g, ' ')}</p>
          </div>
        </div>

        <div className="mt-3 text-xs">
          <p className="text-[10px] uppercase tracking-wide text-gray-500">Project</p>
          <p className="font-semibold">{grn.projectName ?? grn.projectSite ?? '—'}</p>
          {grn.projectAddress && <p className="text-gray-600">{grn.projectAddress}</p>}
        </div>

        <div className="grid grid-cols-4 gap-3 mt-3">
          {field('Party / Supplier', grn.supplierName)}
          {field('Bill No', grn.billNo)}
          {field('Bill Date', grn.billDate ? fmtDate(grn.billDate) : null)}
          {field('Challan No', grn.challanNo)}
          {field('Vehicle No', grn.vehicleNo)}
          {field('Gate Entry No', grn.gateEntryNo)}
          {field('Store Entry No', grn.storeEntryNo)}
          {field('Purchase Order', grn.poId ? poDocNo ?? 'Unavailable' : null)}
          {field('Warehouse', warehouseLabel)}
          {field('Receipt Date', fmtDate(grn.receiptDate))}
        </div>

        <table className="w-full mt-4 text-xs border-collapse">
          <thead>
            <tr className="bg-gray-100 text-left">
              <th className="border border-gray-300 px-2 py-1.5 w-8">#</th>
              <th className="border border-gray-300 px-2 py-1.5">Material Description</th>
              <th className="border border-gray-300 px-2 py-1.5 w-12">Unit</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-16">Qty</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-20">Rate</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-24">Amount</th>
              <th className="border border-gray-300 px-2 py-1.5 w-28">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={r.id}>
                <td className="border border-gray-300 px-2 py-1.5">{idx + 1}</td>
                <td className="border border-gray-300 px-2 py-1.5">{r.productName}</td>
                <td className="border border-gray-300 px-2 py-1.5">{r.unit}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{r.qty}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{money(r.rate)}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{money(r.amount)}</td>
                <td className="border border-gray-300 px-2 py-1.5">{r.remarks ?? ''}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td colSpan={5} className="border border-gray-300 px-2 py-1.5 text-center">Total</td>
              <td className="border border-gray-300 px-2 py-1.5 text-center">{money(total)}</td>
              <td className="border border-gray-300 px-2 py-1.5" />
            </tr>
          </tbody>
        </table>

        {grn.remarks && (
          <p className="mt-3 text-xs text-gray-700"><span className="font-semibold">Remarks:</span> {grn.remarks}</p>
        )}

        {attachments.length > 0 && (
          <div className="mt-3 text-xs text-gray-600">
            <p className="font-semibold flex items-center gap-1"><FiPaperclip /> Attachments ({attachments.length})</p>
            <ul className="list-disc list-inside">
              {attachments.map((a) => <li key={a.id}>{a.category.replace(/_/g, ' ')} - {a.fileName}</li>)}
            </ul>
          </div>
        )}

        <div className="grid grid-cols-3 gap-6 mt-16 text-center text-[11px] text-gray-600">
          {['Store Manager', 'Project Manager', 'GM Project'].map((label) => (
            <div key={label}>
              <div className="border-t border-gray-400 mt-10 pt-1">{label}</div>
            </div>
          ))}
        </div>

        <p className="mt-6 text-center text-[10px] text-gray-400">This is a computer-generated Material Received Note. Original receipt is retained as an attachment.</p>
      </div>
    </div>
  );
}
