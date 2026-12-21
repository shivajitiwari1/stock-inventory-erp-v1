'use client'
import PageLoader from '@/components/PageLoader'
import {useEffect,useState} from 'react'
type Row=Record<string,string>
export default function Support(){
 const [data,setData]=useState<{rows:Row[],messages:Row[]}>()
 const [error,setError]=useState('')
 async function request(form?:HTMLFormElement){
  try{
   const res=await fetch('/api/support/tickets',form?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))}:{})
   const result=await res.json()
   if(!res.ok)throw Error(result.error)
   setError('')
   if(form){form.reset();await request()}else setData(result)
  }catch(e){setError((e as Error).message)}
 }
 useEffect(()=>{void request()},[])
 const field="border border-slate-400/40 bg-white dark:bg-slate-800 p-3 rounded-xl"
 const submit=(e:React.FormEvent<HTMLFormElement>)=>{e.preventDefault();void request(e.currentTarget)}
 if(!data&&!error)return <PageLoader/>
 return <section className="p-6 dark:text-white"><h1 className="text-2xl font-semibold">Company support</h1>
 <form className="grid gap-3 my-6" onSubmit={submit}><input className={field} name="subject" placeholder="Subject" required/><select className={field} name="category"><option>Technical</option><option>Subscription</option><option>Billing</option></select><select name="priority" className={field}><option>NORMAL</option><option>HIGH</option><option>LOW</option></select><textarea name="description" className={field} placeholder="How can we help?" required/><button className="p-3 rounded-xl bg-blue-600 text-white">Create ticket</button></form>
 {error&&<p role="alert">{error}</p>}{data&&!data.rows.length&&<p>No tickets yet.</p>}
 {data?.rows.map(r=><article className={field} key={r.id}><h2 className="font-bold">{r.subject} · {r.status}</h2><p>{r.description}</p>{data.messages.filter(m=>m.ticket===r.id).map((m,i)=><p className="my-3" key={i}>{m.created} · {m.body}</p>)}
 {r.status!=='CLOSED'&&<form onSubmit={submit}><input type="hidden" name="ticket" value={r.id}/><input className={field} name="description" required placeholder="Reply"/><button className="mx-4">Send reply</button></form>}</article>)}</section>
}

