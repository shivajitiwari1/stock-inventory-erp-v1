'use client';
import { useEffect, useState } from 'react';
export default function AdminsPage(){
  const [users,setUsers]=useState<any[]>([]); const [err,setErr]=useState('');
  useEffect(()=>{(async()=>{const r=await fetch('/api/platform/admins'); const d=await r.json(); if(r.ok) setUsers(d.users??[]); else setErr(d.error||'Failed');})();},[]);
  return <div className="space-y-4"><div><h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Platform Admin Users</h1><p className="text-sm text-gray-500">Users with ADMIN role. Platform admin separation is enforced by portal login and role checks.</p></div>{err&&<p className="text-sm text-red-600">{err}</p>}<div className="bg-white dark:bg-slate-800 border rounded-xl overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left text-gray-500 border-b"><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Status</th><th className="p-3">Last Login</th></tr></thead><tbody>{users.map((u:any)=><tr key={u.id} className="border-t"><td className="p-3">{u.name}</td><td className="p-3 text-xs">{u.email}</td><td className="p-3">{u.status}</td><td className="p-3 text-xs">{u.lastLogin?new Date(u.lastLogin).toLocaleString():'—'}</td></tr>)}{users.length===0&&<tr><td className="p-4 text-gray-400" colSpan={4}>No admin users visible.</td></tr>}</tbody></table></div></div>;
}

