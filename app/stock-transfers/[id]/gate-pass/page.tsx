'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { FiPrinter, FiArrowLeft } from 'react-icons/fi';

interface Transfer {
  id: string; fromWarehouseId: string; toWarehouseId: string; productName: string;
  productId: string | null; quantity: number; status: string; date: string;
}
interface Warehouse { id: string; name: string; location: string | null }

export default function GatePassPage() {
  const params = useParams<{ id: string }>();
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!params?.id) return;
    Promise.all([
      fetch(`/api/stock-transfers/${params.id}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      fetch('/api/warehouses').then((r) => r.json()),
    ])
      .then(([t, w]) => { setTransfer(t); setWarehouses(Array.isArray(w) ? w : []); })
      .catch(() => setError('Stock transfer could not be loaded.'));
  }, [params?.id]);

  if (error) return <p className="p-8 text-red-600">{error}</p>;
  if (!transfer) return <p className="p-8 text-gray-400">Loading…</p>;

  const from = warehouses.find((w) => w.id === transfer.fromWarehouseId);
  const to = warehouses.find((w) => w.id === transfer.toWarehouseId);
  // Internal ids may carry a "demo" marker - never show it on printed documents.
  const clean = (value: string | null | undefined) =>
    (value ?? '').replace(/demo_?/gi, '').replace(/^[_-]+/, '') || '—';
  const gatePassNo = `GP-${clean(transfer.id).replace(/[^A-Za-z0-9]/g, '').toUpperCase()}`;

  return (
    <div className="min-h-screen bg-gray-200 dark:bg-slate-900 print:bg-white">
      <div className="print:hidden sticky top-0 z-10 bg-white dark:bg-slate-800 border-b border-gray-300 dark:border-slate-700 px-4 py-3 flex items-center justify-between">
        <a href="/stock-transfers" className="flex items-center gap-2 text-sm text-gray-600 dark:text-slate-300 hover:text-blue-600"><FiArrowLeft /> Back to Stock Transfers</a>
        <button onClick={() => window.print()} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
          <FiPrinter /> Download / Print Gate Pass
        </button>
      </div>

      <div className="mx-auto my-6 bg-white text-gray-900 shadow-xl print:shadow-none print:my-0 w-[210mm] max-w-full min-h-[297mm] p-[12mm] print:p-[10mm]">
        <div className="flex justify-between items-start border-b-2 border-gray-800 pb-3">
          <div>
            <h1 className="text-xl font-bold">SSB Group</h1>
            <p className="text-xs text-gray-600">Stock Inventory ERP - Material Gate Pass</p>
          </div>
          <div className="text-right">
            <h2 className="text-lg font-bold tracking-wide">GATE PASS</h2>
            <p className="text-sm font-semibold">{gatePassNo}</p>
            <p className="text-xs text-gray-600">Date: {new Date(transfer.date).toLocaleDateString('en-IN')}</p>
            <p className="text-xs text-gray-600">Status: {transfer.status.replace(/_/g, ' ')}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 mt-5 text-sm">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-gray-500">From Warehouse</p>
            <p className="font-semibold">{from?.name ?? transfer.fromWarehouseId}</p>
            {from?.location && <p className="text-xs text-gray-600">{from.location}</p>}
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wide text-gray-500">To Warehouse</p>
            <p className="font-semibold">{to?.name ?? transfer.toWarehouseId}</p>
            {to?.location && <p className="text-xs text-gray-600">{to.location}</p>}
          </div>
        </div>

        <table className="w-full mt-5 text-xs border-collapse">
          <thead>
            <tr className="bg-gray-100 text-left">
              <th className="border border-gray-300 px-2 py-1.5 w-8">#</th>
              <th className="border border-gray-300 px-2 py-1.5">Material</th>
              <th className="border border-gray-300 px-2 py-1.5">Product ID</th>
              <th className="border border-gray-300 px-2 py-1.5 text-right w-20">Quantity</th>
              <th className="border border-gray-300 px-2 py-1.5 w-28">Remarks</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-gray-300 px-2 py-3">1</td>
              <td className="border border-gray-300 px-2 py-3">{transfer.productName}</td>
              <td className="border border-gray-300 px-2 py-3">{clean(transfer.productId)}</td>
              <td className="border border-gray-300 px-2 py-3 text-right font-semibold">{Number(transfer.quantity)}</td>
              <td className="border border-gray-300 px-2 py-3"></td>
            </tr>
          </tbody>
        </table>

        <div className="grid grid-cols-3 gap-6 mt-6 text-xs">
          <div><p className="text-gray-500">Vehicle No</p><div className="border-b border-gray-400 h-6" /></div>
          <div><p className="text-gray-500">Driver Name</p><div className="border-b border-gray-400 h-6" /></div>
          <div><p className="text-gray-500">Transporter</p><div className="border-b border-gray-400 h-6" /></div>
        </div>

        <p className="mt-6 text-[11px] text-gray-600">
          Material listed above is being transferred between warehouses. This gate pass authorises the carrier
          to move the material through the security gate. Please verify quantity at the gate before exit.
        </p>

        <div className="grid grid-cols-4 gap-4 mt-16 text-center text-[11px] text-gray-600">
          {['Issued By (Store)', 'Security Gate', 'Received By', 'Authorised By'].map((label) => (
            <div key={label}>
              <div className="border-t border-gray-400 mt-10 pt-1">{label}</div>
            </div>
          ))}
        </div>

        <p className="mt-6 text-center text-[10px] text-gray-400">This is a computer-generated gate pass.</p>
      </div>
    </div>
  );
}
