'use client';
import { useEffect, useState } from 'react';
export default function EnquiriesPage() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(()=>{(async()=>{const r=await fetch('/api/admin/website'); const d=await r.json(); if(r.ok) setRows(d.contactMessages??[]); })();},[]);
  return <div className="space-y-4"><div><h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Contact Enquiries</h1><p className="text-sm text-gray-500">Messages submitted from the public contact form.</p></div><div className="bg-white dark:bg-slate-800 border rounded-xl overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left text-gray-500 border-b"><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Subject</th><th className="p-3">Message</th><th className="p-3">Created</th></tr></thead><tbody>{rows.map((r)=><tr key={r.id} className="border-t"><td className="p-3">{r.name}</td><td className="p-3 text-xs">{r.email}</td><td className="p-3">{r.subject||'—'}</td><td className="p-3 text-xs text-gray-500 max-w-md">{r.message}</td><td className="p-3 text-xs text-gray-500">{r.createdAt?new Date(r.createdAt).toLocaleString():'—'}</td></tr>)}{rows.length===0&&<tr><td className="p-4 text-gray-400" colSpan={5}>No enquiries.</td></tr>}</tbody></table></div></div>;
}
