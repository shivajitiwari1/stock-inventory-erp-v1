'use client';

import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FiPlus, FiSearch, FiX } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface StockIssue {
  id: string; productId: string; productName: string; quantity: number | string;
  returnedQty?: number | string; unit: string; warehouseId: string; warehouseName?: string;
  projectId?: string; projectName?: string; contractorName: string; issueDate: string;
  status: string; purpose: string | null; notes: string | null;
}
interface Product { id: string; name: string; unitType?: string }
interface Contractor { id: string; name: string; role: string; status?: string }
interface Warehouse { id: string; name: string; status?: string; projectId?: string; shared?: number | string | boolean }
interface Project { id: string; name: string; status: string }
const STATUSES = ['Issued', 'Partially Returned', 'Fully Returned', 'Completed', 'Damaged', 'Lost'];
const input = 'w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-gray-900 dark:text-slate-100 px-3 py-2.5 text-sm';
const label = 'block text-sm font-medium text-gray-700 dark:text-slate-200 mb-1';
const primary = 'bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-semibold';
const pagesize = 20;
const emptyForm = () => ({productId:'', projectId:'', warehouseId:'', contractorId:'', quantity:'', issueDate:new Date().toISOString().slice(0,10), gatePass:'', notes:''});

export default function StockIssuesPage() {
  const {canDo, user} = useAuth();
  const [rows, setRows] = useState<StockIssue[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [open, setOpen] = useState(false);
  const [mastersLoading, setMastersLoading] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const allowedReturn = user?.modules?.includes('mrtn') && canDo('stock-issues','add') && canDo('stock-issues','post');

  useEffect(() => {
    const ac = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true); setError(false);
      try {
        const params = new URLSearchParams({page:String(page), pageSize:String(pagesize),search,status});
        const res = await fetch('/api/stock-issues?'+params,{signal:ac.signal});
        if (!res.ok) throw new Error('Unable to load material issues');
        const data = await res.json();
        if (!Array.isArray(data.rows)) throw new Error('Unexpected response');
        if (!ac.signal.aborted) {setRows(data.rows);setTotal(Number(data.total ?? 0));}
      } catch {if (!ac.signal.aborted) setError(true);}
      finally {if (!ac.signal.aborted) setLoading(false);}
    },search ? 250 : 0);
    return () => {clearTimeout(timer);ac.abort();};
  },[page,search,status,refresh]);

  async function openCreate() {
    setForm(emptyForm());setOpen(true);setMastersLoading(true);setSaveError('');
    try {
      const responses = await Promise.all(['/api/products','/api/contractors','/api/warehouses','/api/projects/context'].map(path=>fetch(path)));
      if(responses.some(r=>!r.ok)) throw new Error('Could not load master data');
      const [p,c,w,pr]=await Promise.all(responses.map(r=>r.json()));
      if(!Array.isArray(p)||!Array.isArray(c)||!Array.isArray(w)||!Array.isArray(pr.projects)) throw new Error('Invalid master data response');
      setProducts(p);setContractors(c);setWarehouses(w);
      const active:Project[]=pr.projects.filter((x:Project)=>x.status==='ACTIVE');
      setProjects(active);
      if(active.length===1) setForm(f=>({...f,projectId:active[0].id}));
    } catch {setSaveError('Unable to load master data. Close and try again.');}
    finally {setMastersLoading(false);}
  }
  async function save(e:React.FormEvent) {
    e.preventDefault();setSaving(true);setSaveError('');
    try {
      const res=await fetch('/api/stock-issues',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,quantity:Number(form.quantity)})});
      const data=await res.json();
      if(!res.ok){setSaveError(data.error || 'Could not post material issue');return;}
      setOpen(false);setSearch('');setStatus('');setPage(1);setRefresh(n=>n+1);
    } catch {setSaveError('Network error. Please try again.');}
    finally {setSaving(false);}
  }
  const pages=Math.max(1,Math.ceil(total/pagesize));
  if(initialLoading) return <PageLoader />;
  if(error) return <PageLoadError />;
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-3 items-center justify-between">
      <div><h1 className="erp-page-title">Material Issues (MIS)</h1><p className="text-sm text-gray-500 dark:text-slate-400">Posted issues are permanent stock records. Record returns through Material Return Notes.</p></div>
      {canDo('stock-issues','add') && canDo('stock-issues','post') && <button className={primary+' flex items-center gap-2'} onClick={openCreate}><FiPlus/> Issue Material</button>}
    </div>
    <div className="flex flex-wrap gap-3 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-4">
      <div className="relative flex-1 min-w-[200px]"><FiSearch className="absolute left-3 top-3 text-gray-400"/><input aria-label="Search material issues" className={input+' pl-9'} value={search} placeholder="Search item, issue number or contractor…" onChange={e=>{setPage(1);setSearch(e.target.value);}}/></div>
      <select aria-label="Issue status" className={input+' sm:w-52'} value={status} onChange={e=>{setPage(1);setStatus(e.target.value);}}><option value="">All statuses</option>{STATUSES.map(s=><option key={s}>{s}</option>)}</select>
    </div>
    <div className="rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 overflow-hidden">
      <div className="overflow-x-auto"><table className="w-full text-sm text-left">
        <thead className="bg-gray-50 dark:bg-slate-700 text-xs text-gray-600 dark:text-slate-300"><tr>{['Issue Number','Project Name','Warehouse','Material','Issued Quantity','Returned Quantity','Contractor / Worker','Issue Date','Status','Gate Pass'].map(h=><th key={h} className="px-4 py-3 whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-gray-100 dark:divide-slate-700 text-gray-800 dark:text-slate-200">
          {loading?<tr><td colSpan={10} className="p-8 text-center">Loading material issues…</td></tr>:!rows.length?<tr><td colSpan={10} className="p-8 text-center">No material issues found.</td></tr>:rows.map(r=><tr key={r.id}>
            <td className="px-4 py-3 font-mono text-xs">{r.id}</td><td className="px-4 py-3">{r.projectName||'Unassigned'}</td><td className="px-4 py-3">{r.warehouseName||r.warehouseId}</td><td className="px-4 py-3 font-medium">{r.productName}</td><td className="px-4 py-3">{r.quantity} {r.unit}</td><td className="px-4 py-3">{r.returnedQty??0} {r.unit}</td><td className="px-4 py-3">{r.contractorName}</td><td className="px-4 py-3">{r.issueDate?.slice(0,10)||'—'}</td><td className="px-4 py-3">{r.status}</td><td className="px-4 py-3">{r.purpose||'—'}</td>
          </tr>)}
        </tbody>
      </table></div>
      <div className="flex items-center justify-between flex-wrap gap-3 border-t border-gray-200 dark:border-slate-700 p-3 text-sm text-gray-600 dark:text-slate-300">
        <span>Page {page} of {pages} · {total} records</span><div className="flex gap-2">
        {allowedReturn&&<Link href="/material-return" className="px-3 py-1.5 text-blue-500 font-semibold">Material Returns</Link>}
        <button disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)} className="px-3 py-1.5 rounded border border-gray-300 dark:border-slate-600 disabled:opacity-40">Previous</button>
        <button disabled={page>=pages||loading} onClick={()=>setPage(p=>p+1)} className="px-3 py-1.5 rounded border border-gray-300 dark:border-slate-600 disabled:opacity-40">Next</button></div>
      </div>
    </div>
    {open&&<div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="mis-title">
      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-5"><h2 id="mis-title" className="text-xl font-semibold text-gray-900 dark:text-slate-100">New Material Issue</h2><button aria-label="Close" onClick={()=>setOpen(false)} disabled={saving}><FiX/></button></div>
        {saveError&&<p role="alert" className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded">{saveError}</p>}
        {mastersLoading?<p className="p-6 text-center">Loading master data…</p>:<form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label htmlFor="mis-project" className={label}>Project Name *</label><select id="mis-project" required className={input} value={form.projectId} onChange={e=>setForm(f=>({...f,projectId:e.target.value,warehouseId:''}))}><option value="">Select project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div><label htmlFor="mis-warehouse" className={label}>Warehouse *</label><select id="mis-warehouse" required className={input} value={form.warehouseId} onChange={e=>setForm(f=>({...f,warehouseId:e.target.value}))}><option value="">Select project warehouse</option>{warehouses.filter(w=>w.status==='ACTIVE'&&w.projectId===form.projectId&&Number(w.shared??0)!==1).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
          <div><label htmlFor="mis-product" className={label}>Material *</label><select id="mis-product" required className={input} value={form.productId} onChange={e=>setForm(f=>({...f,productId:e.target.value}))}><option value="">Select material</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div><label htmlFor="mis-quantity" className={label}>Issue Quantity ({products.find(p=>p.id===form.productId)?.unitType||'unit'}) *</label><input id="mis-quantity" type="number" min="1" step="1" required className={input} value={form.quantity} onChange={e=>setForm(f=>({...f,quantity:e.target.value}))}/></div>
          <div><label htmlFor="mis-contractor" className={label}>Contractor / Worker *</label><select id="mis-contractor" required className={input} value={form.contractorId} onChange={e=>setForm(f=>({...f,contractorId:e.target.value}))}><option value="">Select contractor</option>{contractors.filter(c=>!c.status||c.status==='ACTIVE').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label htmlFor="mis-date" className={label}>Issue Date *</label><input id="mis-date" type="date" required className={input} value={form.issueDate} onChange={e=>setForm(f=>({...f,issueDate:e.target.value}))}/></div>
          <div><label htmlFor="mis-pass" className={label}>Gate Pass Number (optional)</label><input id="mis-pass" className={input} value={form.gatePass} onChange={e=>setForm(f=>({...f,gatePass:e.target.value}))}/></div>
          <div><label htmlFor="mis-remarks" className={label}>Remarks (optional)</label><input id="mis-remarks" className={input} value={form.notes} onChange={e=>setForm(f=>({...f,notes:e.target.value}))}/></div>
          <p className="sm:col-span-2 text-sm text-gray-500 dark:text-slate-400">Posting immediately deducts available stock. This issue form supports whole-number quantities and project-assigned warehouses. Use a Material Return Note for returned material.</p>
          <div className="sm:col-span-2 flex justify-end gap-3"><button type="button" disabled={saving} onClick={()=>setOpen(false)} className="px-4 py-2 rounded border border-gray-300 dark:border-slate-600">Cancel</button><button type="submit" disabled={saving} className={primary}>{saving?'Posting…':'Post Material Issue'}</button></div>
        </form>}
      </div>
    </div>}
  </div>;
}
