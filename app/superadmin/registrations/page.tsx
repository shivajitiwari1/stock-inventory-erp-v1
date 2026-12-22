'use client';
import { useEffect, useState } from 'react';
import { FiCheck, FiX } from 'react-icons/fi';
export default function RegistrationsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const load = async () => { const r = await fetch('/api/admin/website'); const d = await r.json(); if (r.ok) setRows(d.registrations ?? []); else setMsg(d.error || 'Failed'); };
  useEffect(() => { load(); }, []);
  const act = async (id: string, action: string) => {
    setMsg('');
    const r = await fetch('/api/admin/website', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'registration', id, action }) });
    const d = await r.json(); setMsg(r.ok ? `Registration ${action}.` : (d.error || 'Failed')); load();
  };
  return <div className="space-y-4"><div><h1 className="erp-page-title dark:text-slate-100">Registration Requests</h1><p className="text-sm text-gray-500">Review company registration requests. Approve to provision a company.</p></div>{msg && <p className="text-sm text-blue-700">{msg}</p>}<div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left text-gray-500 border-b border-gray-200 dark:border-slate-700"><th className="p-3">Company</th><th className="p-3">Admin</th><th className="p-3">Plan</th><th className="p-3">Status</th><th className="p-3">Created</th><th className="p-3">Action</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id} className="border-t border-gray-100 dark:border-slate-700"><td className="p-3"><div className="font-medium text-gray-800 dark:text-slate-100">{r.companyName}</div><div className="text-xs text-gray-400">{r.companySlug || r.id}</div></td><td className="p-3 text-gray-600 dark:text-slate-300"><div>{r.adminName}</div><div className="text-xs text-gray-400">{r.adminEmail}</div></td><td className="p-3">{r.requestedPlan}</td><td className="p-3">{r.status}</td><td className="p-3 text-xs text-gray-500">{r.createdAt ? new Date(r.createdAt).toLocaleString() : '—'}</td><td className="p-3">{r.status === 'PENDING' ? <div className="flex gap-2"><button onClick={() => act(r.id, 'approve')} title="Approve" aria-label="Approve" className="p-1 text-green-600 hover:text-green-800"><FiCheck className="w-4 h-4" /></button><button onClick={() => act(r.id, 'reject')} title="Reject" aria-label="Reject" className="p-1 text-red-500 hover:text-red-700"><FiX className="w-4 h-4" /></button></div> : <span className="text-xs text-gray-400">—</span>}</td></tr>)}{rows.length===0 && <tr><td className="p-4 text-gray-400" colSpan={6}>No registration requests.</td></tr>}</tbody></table></div></div>;
}
