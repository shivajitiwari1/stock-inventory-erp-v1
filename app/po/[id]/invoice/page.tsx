'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { FiPrinter, FiArrowLeft } from 'react-icons/fi';

interface PoItem {
  id: string; productName: string; hsn: string | null; unit: string;
  orderedQty: string; rate: string; taxPercent: string;
}
interface Company { name: string; legalName: string | null; address: string | null; city: string | null; state: string | null; pincode: string | null; gstin: string | null; pan: string | null; phone: string | null; email: string | null }
interface Warehouse { id: string; name: string }
interface PoData {
  id: string; docNo: string; supplierName: string; warehouseId: string | null; projectSite: string | null;
  orderDate: string | null; expectedDate: string | null; paymentTerms: string | null; deliveryTerms: string | null;
  status: string; remarks: string | null; company: Company | null; items: PoItem[];
}

const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`;
}

function numToWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const hundred = Math.floor((num % 1000) / 100);
  const rest = Math.floor(num % 100);
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(twoDigits(rest));
  return parts.join(' ');
}

export default function PoInvoicePage() {
  const params = useParams<{ id: string }>();
  const [po, setPo] = useState<PoData | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!params?.id) return;
    Promise.all([
      fetch(`/api/po/${params.id}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      fetch('/api/warehouses').then((r) => r.json()).catch(() => []),
    ])
      .then(([poData, whData]) => { setPo(poData); setWarehouses(Array.isArray(whData) ? whData : []); })
      .catch(() => setError('Purchase order could not be loaded.'));
  }, [params?.id]);

  if (error) return <p className="p-8 text-red-600">{error}</p>;
  if (!po) return <p className="p-8 text-gray-400">Loading…</p>;

  const lines = po.items.map((i) => {
    const qty = Number(i.orderedQty);
    const rate = Number(i.rate);
    const taxable = qty * rate;
    const tax = taxable * (Number(i.taxPercent) || 0) / 100;
    return { ...i, qty, rate, taxable, tax, total: taxable + tax };
  });
  const subTotal = lines.reduce((s, l) => s + l.taxable, 0);
  const taxTotal = lines.reduce((s, l) => s + l.tax, 0);
  const grandTotal = subTotal + taxTotal;
  const company = po.company;

  return (
    <div className="min-h-screen bg-gray-200 dark:bg-slate-900 print:min-h-0 print:bg-white">
      {/* Toolbar (never printed) */}
      <div className="print:hidden sticky top-0 z-10 bg-white dark:bg-slate-800 border-b border-gray-300 dark:border-slate-700 px-4 py-3 flex items-center justify-between">
        <a href="/po" className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-300 hover:text-blue-600"><FiArrowLeft /> Back to Purchase Orders</a>
        <button onClick={() => window.print()} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
          <FiPrinter /> Print / Save as PDF
        </button>
      </div>

      {/* A4 sheet */}
      <div className="mx-auto my-6 bg-white text-gray-900 shadow-xl print:shadow-none print:my-0 w-[210mm] max-w-full min-h-[297mm] p-[12mm] erp-print-doc print:w-full print:min-h-0 print:p-0">
        {/* Header */}
        <div className="flex justify-between items-start border-b-2 border-gray-800 pb-3">
          <div>
            <h1 className="text-xl font-bold">{company?.legalName || company?.name || 'SSB Group'}</h1>
            {company?.address && <p className="text-xs text-gray-600 max-w-64">{company.address}</p>}
            <p className="text-xs text-gray-600">
              {[company?.city, company?.state, company?.pincode].filter(Boolean).join(', ')}
            </p>
            <p className="text-xs text-gray-600">
              {company?.gstin ? `GSTIN: ${company.gstin}` : ''}{company?.phone ? ` · ${company.phone}` : ''}{company?.email ? ` · ${company.email}` : ''}
            </p>
          </div>
          <div className="text-right">
            <h2 className="text-lg font-bold tracking-wide">PURCHASE ORDER</h2>
            <p className="text-sm font-semibold">{po.docNo}</p>
            <p className="text-xs text-gray-600">Date: {po.orderDate ?? '—'}</p>
            <p className="text-xs text-gray-600">Expected: {po.expectedDate ?? '—'}</p>
            <p className="text-xs text-gray-600">Status: {po.status.replace(/_/g, ' ')}</p>
          </div>
        </div>

        {/* Parties */}
        <div className="grid grid-cols-2 gap-4 mt-4 text-sm">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-gray-500">Supplier</p>
            <p className="font-semibold">{po.supplierName}</p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wide text-gray-500">Deliver To</p>
            <p className="font-semibold">{po.warehouseId ? (warehouses.find((w) => w.id === po.warehouseId)?.name ?? 'Unavailable (archived or removed)') : '—'}</p>
            {po.projectSite && <p className="text-xs text-gray-600">Project: {po.projectSite}</p>}
          </div>
        </div>

        {/* Items */}
        <table className="w-full mt-4 text-xs border-collapse">
          <thead>
            <tr className="bg-gray-100 text-left">
              <th className="border border-gray-300 px-2 py-1.5 w-8">#</th>
              <th className="border border-gray-300 px-2 py-1.5">Description</th>
              <th className="border border-gray-300 px-2 py-1.5">HSN</th>
              <th className="border border-gray-300 px-2 py-1.5 w-12">Unit</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-16">Qty</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-20">Rate</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-24">Taxable</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-14">GST%</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-20">GST</th>
              <th className="border border-gray-300 px-2 py-1.5 text-center w-24">Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, idx) => (
              <tr key={l.id}>
                <td className="border border-gray-300 px-2 py-1.5">{idx + 1}</td>
                <td className="border border-gray-300 px-2 py-1.5">{l.productName}</td>
                <td className="border border-gray-300 px-2 py-1.5">{l.hsn ?? ''}</td>
                <td className="border border-gray-300 px-2 py-1.5">{l.unit}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{l.qty}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{money(l.rate)}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{money(l.taxable)}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{Number(l.taxPercent) || 0}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{money(l.tax)}</td>
                <td className="border border-gray-300 px-2 py-1.5 text-center">{money(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <div className="flex justify-between mt-3 text-xs">
          <div className="max-w-[60%]">
            <p className="uppercase tracking-wide text-gray-500 text-[11px]">Amount in words</p>
            <p className="font-medium">Rupees {numToWords(Math.floor(grandTotal))} and {Math.round((grandTotal % 1) * 100)} Paise Only</p>
            {(po.paymentTerms || po.deliveryTerms || po.remarks) && (
              <div className="mt-3 space-y-0.5 text-gray-700">
                {po.paymentTerms && <p><span className="font-semibold">Payment terms:</span> {po.paymentTerms}</p>}
                {po.deliveryTerms && <p><span className="font-semibold">Delivery terms:</span> {po.deliveryTerms}</p>}
                {po.remarks && <p><span className="font-semibold">Remarks:</span> {po.remarks}</p>}
              </div>
            )}
          </div>
          <table className="w-56 text-xs">
            <tbody>
              <tr><td className="py-0.5 text-gray-600">Subtotal</td><td className="py-0.5 text-center">{money(subTotal)}</td></tr>
              <tr><td className="py-0.5 text-gray-600">GST</td><td className="py-0.5 text-center">{money(taxTotal)}</td></tr>
              <tr className="border-t border-gray-400 font-bold text-sm"><td className="pt-1">Grand Total</td><td className="pt-1 text-center">₹ {money(grandTotal)}</td></tr>
            </tbody>
          </table>
        </div>

        {/* Signatures */}
        <div className="grid grid-cols-4 gap-4 mt-12 text-center text-[11px] text-gray-600">
          {['Prepared By', 'Checked By', 'Approved By', 'Supplier Acknowledgement'].map((label) => (
            <div key={label}>
              <div className="border-t border-gray-400 mt-10 pt-1">{label}</div>
            </div>
          ))}
        </div>

        <p className="mt-6 text-center text-[10px] text-gray-400">This is a computer-generated purchase order. Goods once delivered are subject to inspection at the receiving warehouse.</p>
      </div>
    </div>
  );
}
