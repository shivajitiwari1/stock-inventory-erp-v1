'use client';

import { useState } from 'react';
import { FiCheckCircle, FiAlertTriangle } from 'react-icons/fi';

interface SampleField { key: string; value: string; confidence: number }
interface SampleLine { desc: string; unit: string; qty: string; rate: string; amount: string }
interface Sample {
  id: string;
  label: string;
  title: string;
  meta: [string, string][];
  lines: SampleLine[];
  fields: SampleField[];
}

const SAMPLES: Sample[] = [
  {
    id: 'mrn',
    label: 'Material Received Note',
    title: 'MATERIAL RECEIVED NOTE',
    meta: [
      ['MRN No', 'MRN-2026-0142'], ['Date', '18/12/2026'],
      ['Supplier', 'ULTRATECH CEMENT'], ['Bill No', 'INV-777'],
      ['PO Ref', 'PO-2026-0087'], ['Vehicle', 'MH-02 AB 1234'],
    ],
    lines: [
      { desc: 'Cement OPC 53', unit: 'BAG', qty: '100', rate: '380.00', amount: '38,000.00' },
      { desc: 'PPC Cement', unit: 'BAG', qty: '40', rate: '360.00', amount: '14,400.00' },
    ],
    fields: [
      { key: 'MRN Number', value: 'MRN-2026-0142', confidence: 96 },
      { key: 'Supplier', value: 'ULTRATECH CEMENT', confidence: 88 },
      { key: 'Bill / Invoice No', value: 'INV-777', confidence: 91 },
      { key: 'Document Date', value: '18/12/2026', confidence: 94 },
      { key: 'Purchase Order', value: 'PO-2026-0087', confidence: 64 },
      { key: 'Total Amount', value: '52,400.00', confidence: 89 },
    ],
  },
  {
    id: 'invoice',
    label: 'Supplier Invoice',
    title: 'TAX INVOICE',
    meta: [
      ['Invoice No', 'SI-2026-0031'], ['Date', '12/12/2026'],
      ['Supplier', 'STEEL MART SUPPLIERS'], ['GSTIN', '27ABCDE1234F1Z5'],
      ['PO Ref', 'PO-2026-0091'], ['Due Date', '11/01/2027'],
    ],
    lines: [
      { desc: 'TMT Steel 12mm', unit: 'KG', qty: '500', rate: '62.00', amount: '31,000.00' },
      { desc: 'TMT Steel 16mm', unit: 'KG', qty: '250', rate: '61.00', amount: '15,250.00' },
    ],
    fields: [
      { key: 'Invoice Number', value: 'SI-2026-0031', confidence: 93 },
      { key: 'GSTIN', value: '27ABCDE1234F1Z5', confidence: 85 },
      { key: 'Supplier', value: 'STEEL MART SUPPLIERS', confidence: 81 },
      { key: 'Document Date', value: '12/12/2026', confidence: 90 },
      { key: 'Taxable Amount', value: '46,250.00', confidence: 68 },
      { key: 'Total Amount', value: '54,575.00', confidence: 87 },
    ],
  },
];

/** Interactive OCR demonstration with clearly-labelled sample documents (dark public theme). */
export default function OcrDemo() {
  const [active, setActive] = useState(0);
  const [run, setRun] = useState(0);
  const sample = SAMPLES[active];

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] shadow-2xl shadow-black/40">
      <div className="flex flex-wrap items-center gap-2.5 border-b border-white/10 px-5 py-4">
        {SAMPLES.map((s, i) => (
          <button key={s.id} onClick={() => { setActive(i); setRun((r) => r + 1); }}
            className={`rounded-full px-4 py-2 text-xs font-medium transition-all sm:text-sm ${i === active
              ? 'bg-gradient-to-r from-blue-500 to-violet-600 text-white shadow-lg shadow-blue-900/30'
              : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'}`}>
            {s.label}
          </button>
        ))}
        <button onClick={() => setRun((r) => r + 1)}
          className="rounded-lg bg-gradient-to-r from-blue-500 to-violet-600 px-4 py-2 text-xs font-medium text-white transition-all hover:brightness-110 sm:ml-auto sm:text-sm">
          Run OCR ↻
        </button>
      </div>

      <div className="grid gap-0 lg:grid-cols-2">
        {/* Document preview with animated scan line */}
        <div className="relative min-h-80 overflow-hidden border-b border-white/10 bg-[#080D1F] p-5 sm:p-7 lg:border-b-0 lg:border-r">
          <div key={`${sample.id}-${run}`} className="relative mx-auto w-full max-w-lg animate-fade-in rounded-xl bg-[#ffffff] p-5 shadow-2xl shadow-black/50">
            <div className="pointer-events-none absolute inset-x-0 animate-scan" aria-hidden="true">
              <div className="h-0.5 w-full bg-gradient-to-r from-transparent via-emerald-400 to-transparent" />
            </div>
            <div className="flex items-center justify-between gap-3 border-b-2 border-slate-800 pb-2.5">
              <p className="text-sm font-semibold text-slate-900 sm:text-base">{sample.title}</p>
              <span className="text-[10px] font-medium text-slate-400 sm:text-xs">SAMPLE</span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:text-xs">
              {sample.meta.map(([k, v]) => (
                <div key={k} className="flex min-w-0 gap-1">
                  <dt className="shrink-0 text-slate-400">{k}:</dt>
                  <dd className="min-w-0 break-words font-medium text-slate-700">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 overflow-x-auto">
              <table data-no-sort className="w-full border-collapse text-[10px] sm:text-xs">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-50 text-left text-slate-500">
                    <th className="py-1.5 pr-2">Description</th><th className="py-1.5 pr-2">Unit</th>
                    <th className="py-1.5 pr-2 text-center">Qty</th><th className="py-1.5 pr-2 text-center">Rate</th><th className="py-1.5 text-center">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {sample.lines.map((l) => (
                    <tr key={l.desc} className="border-b border-slate-100 text-slate-600">
                      <td className="py-1.5 pr-2">{l.desc}</td><td className="py-1.5 pr-2">{l.unit}</td>
                      <td className="py-1.5 pr-2 text-center">{l.qty}</td><td className="py-1.5 pr-2 text-center">{l.rate}</td>
                      <td className="py-1.5 text-center">{l.amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-8 flex justify-between gap-2 text-[10px] text-slate-400 sm:text-xs">
              <span>Store Manager</span><span>Project Manager</span><span>GM Project</span>
            </div>
          </div>
          <p className="mt-4 text-center text-xs text-slate-500 sm:text-sm">Sample document · synthetic data only</p>
        </div>

        {/* Extracted data */}
        <div className="p-5 sm:p-7">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400 sm:text-sm">Extracted data (needs verification)</p>
          <ul key={`${sample.id}-fields-${run}`} className="mt-4 space-y-2.5">
            {sample.fields.map((f, i) => {
              const low = f.confidence < 70;
              return (
                <li key={f.key} className={`flex animate-fade-up items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm ${low ? 'border-amber-400/30 bg-amber-500/10' : 'border-white/10 bg-white/[0.03]'}`} style={{ animationDelay: `${i * 90}ms` }}>
                  <span className="w-28 shrink-0 text-slate-400 sm:w-40">{f.key}</span>
                  <span className={`min-w-0 flex-1 truncate font-medium ${low ? 'text-amber-200' : 'text-slate-100'}`}>{f.value}</span>
                  <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-medium sm:text-xs ${low ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                    {low ? <FiAlertTriangle className="h-3.5 w-3.5" /> : <FiCheckCircle className="h-3.5 w-3.5" />}
                    {f.confidence}%
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-sm leading-relaxed text-slate-400">
            Low-confidence values are highlighted for careful checking against the original scan.
            OCR never posts stock or approves documents - a human verifies every field first.
          </p>
        </div>
      </div>
    </div>
  );
}
