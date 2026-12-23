'use client';
import { useEffect, useState } from 'react';

type Row = any;

export default function LabourBillingPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<any>({ billDate: new Date().toISOString().slice(0,10), contractorName: '', periodFrom: '', periodTo: '', deductions: 0, remarks: '', items: [{ workerName:'', workDescription:'', uom:'DAY', quantity:1, rate:0, taxPercent:0 }] });

  async function load() {
    setLoading(true); setError('');
    try {
      const r = await fetch('/api/labour-bills?pageSize=100');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Failed to load');
      setRows(j.rows || []);
    } catch (e:any) { setError(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  function setItem(i:number, key:string, val:any) {
    setForm((f:any) => { const items = [...f.items]; items[i] = { ...items[i], [key]: val }; return { ...f, items }; });
  }
  function addItem() { setForm((f:any)=>({ ...f, items:[...f.items,{ workerName:'', workDescription:'', uom:'DAY', quantity:1, rate:0, taxPercent:0 }]})); }
  function removeItem(i:number) { setForm((f:any)=>({ ...f, items: f.items.filter((_:any,idx:number)=>idx!==i) })); }

  async function submit(e:any) {
    e.preventDefault(); setSaving(true); setError('');
    try {
      const r = await fetch('/api/labour-bills', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(form) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Failed to save');
      setForm({ billDate: new Date().toISOString().slice(0,10), contractorName: '', periodFrom:'', periodTo:'', deductions:0, remarks:'', items:[{ workerName:'', workDescription:'', uom:'DAY', quantity:1, rate:0, taxPercent:0 }] });
      await load();
    } catch (e:any) { setError(e.message); } finally { setSaving(false); }
  }

  const total = form.items.reduce((s:number,it:any)=> s + (Number(it.quantity||0)*Number(it.rate||0)), 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="erp-page-title">Labour Billing</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">Record labour contractor bills with project/cost-centre context, GST, and payment terms.</p>
      </div>

      {error && <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-3 py-2 text-sm">{error}</div>}

      <form onSubmit={submit} className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 space-y-3">
        <h2 className="font-semibold text-gray-800 dark:text-slate-200">New Labour Bill</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="text-sm">Bill Date *<input type="date" className="mt-1 w-full border rounded px-2 py-1.5 bg-transparent" value={form.billDate} onChange={e=>setForm({...form,billDate:e.target.value})} required /></label>
          <label className="text-sm">Contractor Name<input className="mt-1 w-full border rounded px-2 py-1.5 bg-transparent" value={form.contractorName} onChange={e=>setForm({...form,contractorName:e.target.value})} /></label>
          <label className="text-sm">Period From<input type="date" className="mt-1 w-full border rounded px-2 py-1.5 bg-transparent" value={form.periodFrom} onChange={e=>setForm({...form,periodFrom:e.target.value})} /></label>
          <label className="text-sm">Period To<input type="date" className="mt-1 w-full border rounded px-2 py-1.5 bg-transparent" value={form.periodTo} onChange={e=>setForm({...form,periodTo:e.target.value})} /></label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-500"><tr><th className="py-2">Worker</th><th>Work</th><th>UOM</th><th>Qty</th><th>Rate</th><th>Tax %</th><th>Amount</th><th></th></tr></thead>
            <tbody>
              {form.items.map((it:any,i:number)=> (
                <tr key={i} className="border-t border-gray-100 dark:border-slate-700">
                  <td className="py-1 pr-2"><input className="w-full border rounded px-2 py-1 bg-transparent" value={it.workerName} onChange={e=>setItem(i,'workerName',e.target.value)} /></td>
                  <td className="py-1 pr-2"><input className="w-full border rounded px-2 py-1 bg-transparent" value={it.workDescription} onChange={e=>setItem(i,'workDescription',e.target.value)} /></td>
                  <td className="py-1 pr-2"><input className="w-20 border rounded px-2 py-1 bg-transparent" value={it.uom} onChange={e=>setItem(i,'uom',e.target.value)} /></td>
                  <td className="py-1 pr-2"><input type="number" min="0" step="0.01" className="w-24 border rounded px-2 py-1 bg-transparent" value={it.quantity} onChange={e=>setItem(i,'quantity',e.target.value)} /></td>
                  <td className="py-1 pr-2"><input type="number" min="0" step="0.01" className="w-28 border rounded px-2 py-1 bg-transparent" value={it.rate} onChange={e=>setItem(i,'rate',e.target.value)} /></td>
                  <td className="py-1 pr-2"><input type="number" min="0" step="0.01" className="w-20 border rounded px-2 py-1 bg-transparent" value={it.taxPercent} onChange={e=>setItem(i,'taxPercent',e.target.value)} /></td>
                  <td className="py-1 pr-2 text-right">{(Number(it.quantity||0)*Number(it.rate||0)).toFixed(2)}</td>
                  <td className="py-1">{form.items.length>1 && <button type="button" onClick={()=>removeItem(i)} className="text-red-600 text-xs">Remove</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button type="button" onClick={addItem} className="text-sm px-3 py-1.5 border rounded">+ Add line</button>
          <div className="flex items-center gap-4 text-sm">
            <label>Deductions <input type="number" min="0" step="0.01" className="ml-2 w-28 border rounded px-2 py-1 bg-transparent" value={form.deductions} onChange={e=>setForm({...form,deductions:e.target.value})} /></label>
            <span className="font-semibold">Gross: {total.toFixed(2)}</span>
          </div>
        </div>
        <label className="text-sm block">Remarks<textarea className="mt-1 w-full border rounded px-2 py-1.5 bg-transparent" value={form.remarks} onChange={e=>setForm({...form,remarks:e.target.value})} /></label>
        <div className="flex justify-end"><button disabled={saving} className="px-4 py-2 rounded bg-blue-600 text-white text-sm disabled:opacity-50">{saving?'Saving...':'Save Labour Bill'}</button></div>
      </form>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-700 font-semibold text-gray-800 dark:text-slate-200">Labour Bills</div>
        {loading ? <div className="p-4 text-sm text-gray-500">Loading...</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase text-gray-500"><tr><th className="px-4 py-2.5">Doc No</th><th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Contractor</th><th className="px-4 py-2.5">Project</th><th className="px-4 py-2.5 text-right">Gross</th><th className="px-4 py-2.5 text-right">Tax</th><th className="px-4 py-2.5 text-right">Net Payable</th><th className="px-4 py-2.5">Status</th></tr></thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                {rows.map((r:any)=> (
                  <tr key={r.id}><td className="px-4 py-2.5 font-medium">{r.docNo}</td><td className="px-4 py-2.5">{String(r.billDate||'').slice(0,10)}</td><td className="px-4 py-2.5">{r.contractorName||'-'}</td><td className="px-4 py-2.5">{r.projectName||'-'}</td><td className="px-4 py-2.5 text-right">{Number(r.grossAmount||0).toFixed(2)}</td><td className="px-4 py-2.5 text-right">{Number(r.taxAmount||0).toFixed(2)}</td><td className="px-4 py-2.5 text-right font-semibold">{Number(r.netPayable||0).toFixed(2)}</td><td className="px-4 py-2.5">{r.status}</td></tr>
                ))}
                {rows.length===0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-gray-500">No labour bills yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
