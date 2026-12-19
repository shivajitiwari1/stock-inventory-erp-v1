'use client';
import { useEffect, useState } from 'react';
export default function AuditPage(){
  const [rows,setRows]=useState<any[]>([]); const [err,setErr]=useState('');
  useEffect(()=>{(async()=>{const r=await fetch('/api/platform/audit-logs'); const d=await r.json(); if(r.ok) setRows(d.logs??d.items??d.data??[]); else setErr(d.error||'Failed to load audit logs');})();},[]);
  return <div className="space-y-4"><div><h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Security & Audit Logs</h1><p className="text-sm text-gray-500">Platform-visible audit trail (local). Sensitive secrets are not logged.</p></div>{err&&<p className="text-sm text-red-600">{err}</p>}<div className="bg-white dark:bg-slate-800 border rounded-xl overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left text-gray-500 border-b"><th className="p-3">Time</th><th className="p-3">Action</th><th className="p-3">Entity</th><th className="p-3">User</th></tr></thead><tbody>{rows.map((r:any,i:number)=><tr key={r.id||i} className="border-t"><td className="p-3 text-xs text-gray-500">{r.createdAt?new Date(r.createdAt).toLocaleString():r.timestamp?new Date(r.timestamp).toLocaleString():'—'}</td><td className="p-3">{r.action||r.event||'—'}</td><td className="p-3 text-xs">{r.entityType||r.entity||'—'} {r.entityId?`(${r.entityId})`:''}</td><td className="p-3 text-xs">{r.userName||r.actorName||r.userId||'—'}</td></tr>)}{rows.length===0&&<tr><td className="p-4 text-gray-400" colSpan={4}>No audit logs found or access restricted.</td></tr>}</tbody></table></div></div>;
}

