'use client';
import { useEffect, useState } from 'react';
export default function BackupsPage(){
  const [backups,setBackups]=useState<any[]>([]); const [msg,setMsg]=useState('');
  const load=async()=>{const r=await fetch('/api/admin/backups'); const d=await r.json(); if(r.ok) setBackups(d.backups??d.items??[]); else setMsg(d.error||'Failed');};
  useEffect(()=>{load();},[]);
  return <div className="space-y-4"><div><h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Backup & Restore</h1><p className="text-sm text-gray-500">Local backup artifacts. Restore actions must be run via controlled scripts/ops workflow.</p></div>{msg&&<p className="text-sm text-red-600">{msg}</p>}<div className="bg-white dark:bg-slate-800 border rounded-xl overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left text-gray-500 border-b"><th className="p-3">Backup</th><th className="p-3">Size</th><th className="p-3">Created</th></tr></thead><tbody>{backups.map((b:any,i:number)=><tr key={b.id||b.name||i} className="border-t"><td className="p-3 font-mono text-xs">{b.name||b.id||JSON.stringify(b)}</td><td className="p-3 text-xs">{b.size?`${(Number(b.size)/1024/1024).toFixed(2)} MB`:'—'}</td><td className="p-3 text-xs">{b.createdAt?new Date(b.createdAt).toLocaleString():(b.mtime?new Date(b.mtime).toLocaleString():'—')}</td></tr>)}{backups.length===0&&<tr><td className="p-4 text-gray-400" colSpan={3}>No backups found.</td></tr>}</tbody></table></div></div>;
}
