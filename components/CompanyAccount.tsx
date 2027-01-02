'use client'
import PageLoader from './PageLoader'
import CompanyGstForm from './CompanyGstForm'
import {useAuth} from './AuthContext'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import {FiActivity, FiBriefcase, FiCreditCard, FiRefreshCw, FiUser} from 'react-icons/fi'

const tabs:Record<string,string>={company:'Company Settings',profile:'My Profile',subscription:'My Subscription',usage:'Usage & Limits'}
const tabIcons:Record<string,React.ComponentType<{className?:string}>>={company:FiBriefcase,profile:FiUser,subscription:FiCreditCard,usage:FiActivity}
type Details=Record<string,string>

const label=(key:string)=>key.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase())

function parseMeter(value:string){
 const match=String(value).match(/^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/)
 if(!match)return null
 const current=Number(match[1]),max=Number(match[2])
 if(!Number.isFinite(current)||!Number.isFinite(max)||max<=0)return null
 return {current,max,pct:Math.min(100,(current/max)*100)}
}

const METER_COLORS=['linear-gradient(90deg,#60a5fa,#2563eb)','linear-gradient(90deg,#4ade80,#16a34a)','linear-gradient(90deg,#fbbf24,#d97706)','linear-gradient(90deg,#a78bfa,#6d28d9)','linear-gradient(90deg,#2dd4bf,#0f766e)']

export default function CompanyAccount({tab}:{tab:string}){
 const {user,canView}=useAuth()
 const [details,setDetails]=useState<Details>()
 const [error,setError]=useState('')
 const [invoices,setInvoices]=useState<Details[]>([])
 const [nonce,setNonce]=useState(0)
 const [loading,setLoading]=useState(tab!=='profile')
 useEffect(()=>{
  if(tab==='profile')return
  let active=true
  ;(async()=>{
   try{
    const r=await fetch('/api/company/account')
    const body=await r.json()
    if(!r.ok)throw Error(body.error)
    if(!active)return
    setDetails(body[tab==='company'?'profile':tab])
    setInvoices(body.invoices||[])
    setError('')
   }catch(e){ if(active) setError(e instanceof Error?e.message:'Could not load account details') }
   finally{ if(active) setLoading(false) }
  })()
  return ()=>{active=false}
 },[tab,nonce])
 const row:Details|undefined=tab==='profile'
  ?{name:user?.name||'',email:user?.email||'',role:user?.role==='ADMIN'?'Company Administrator':(user?.role||''),status:user?.status||''}
  :details
 const entries=Object.entries(row??{}).filter(([,v])=>v!==undefined&&v!==null&&String(v)!=='')
 const TabIcon=tabIcons[tab]||FiBriefcase
 const meterEntries=entries.map(([key,value])=>({key,value,meter:parseMeter(String(value))}))
 const usageMeters=meterEntries.filter(e=>e.meter)
 const usageAvg=usageMeters.length?Math.round(usageMeters.reduce((sum,e)=>sum+(e.meter?.pct||0),0)/usageMeters.length):0
 const invoiceTotal=invoices.reduce((sum,i)=>sum+(Number(i.amount)||0),0)
 const currency=invoices[0]?.currency||'INR'
 const inr=(value:number)=>currency==='INR'?'₹'+value.toLocaleString('en-IN',{maximumFractionDigits:2}):currency+' '+value.toLocaleString('en-IN',{maximumFractionDigits:2})

 if(loading)return <PageLoader/>
 return <section className="space-y-6">
  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
   <div>
    <p className="erp-eyebrow"><FiBriefcase className="h-3.5 w-3.5" /> Company Workspace</p>
    <h1 className="erp-page-title">{tabs[tab]}</h1>
    <p className="erp-page-sub">{user?.company?.name||'Your company'} · Manage your workspace profile, plan and limits.</p>
   </div>
   {tab!=='profile'&&<button onClick={()=>setNonce(n=>n+1)} className="erp-chip shrink-0" style={{cursor:'pointer'}}>
    <FiRefreshCw className={`h-3.5 w-3.5 ${loading?'animate-spin':''}`} /> Refresh
   </button>}
  </div>

  <div className="erp-segmented">
   {Object.entries(tabs).filter(([key])=>key==='profile'||canView('settings')).map(([key,value])=>{
    const Icon=tabIcons[key]||FiBriefcase
    return <Link key={key} aria-current={key===tab?'page':undefined} className={`erp-seg ${key===tab?'erp-seg-active':''}`} href={'/company-settings'+(key==='company'?'':'?tab='+key)}>
     <Icon className="h-4 w-4" /> {value}
    </Link>
   })}
  </div>

  {error?<div className="erp-panel"><div className="erp-empty">
    <div className="erp-empty-icon"><FiBriefcase className="h-5 w-5" /></div>
    <p className="erp-empty-title">Could not load account details</p>
    <p className="erp-empty-text">{error}</p>
    <button onClick={()=>setNonce(n=>n+1)} className="mt-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Retry</button>
   </div></div>
  :loading?<div className="erp-panel"><div className="erp-panel-body space-y-3"><div className="h-5 w-1/3 animate-pulse rounded bg-gray-200 dark:bg-white/10" /><div className="grid gap-3 sm:grid-cols-2"><div className="h-20 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" /><div className="h-20 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" /><div className="h-20 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" /><div className="h-20 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" /></div></div></div>
  :!row?<div className="erp-panel"><div className="erp-empty">
    <div className="erp-empty-icon"><FiBriefcase className="h-5 w-5" /></div>
    <p className="erp-empty-title">No details available</p>
    <p className="erp-empty-text">This section has nothing to display yet.</p>
   </div></div>
  :<>
   <div className="erp-panel">
    <div className="erp-panel-head">
     <div>
      <h2 className="erp-panel-title">{tab==='usage'?'Resource utilisation':'Account details'}</h2>
      <p className="erp-panel-sub">{tab==='usage'?'Current consumption against your plan limits':tab==='subscription'?'Your current plan, cycle and included modules':'Everything stored for this workspace'}</p>
     </div>
     <span className="erp-chip"><TabIcon className="h-3.5 w-3.5" /> <strong>{entries.length}</strong> fields</span>
    </div>
    <div className="erp-panel-body">
     {tab==='usage'?
      <div className="space-y-5">
       <div className="erp-soft-grid">
        {usageMeters.slice(0,4).map((e,i)=><div key={e.key} className={`erp-soft ${['erp-soft-blue','erp-soft-green','erp-soft-amber','erp-soft-violet'][i%4]}`}>
         <div className="min-w-0">
          <div className="erp-soft-value">{Math.round(e.meter?.pct||0)}%</div>
          <div className="erp-soft-label truncate">{label(e.key)} · {e.value}</div>
         </div>
         <span className="erp-soft-icon"><FiActivity className="h-5 w-5" /></span>
        </div>)}
       </div>
       <div className="erp-bar-list">
        {meterEntries.map((e,i)=><div key={e.key} className="erp-bar-row" style={{gridTemplateColumns:'minmax(110px,170px) minmax(0,1fr) auto'}}>
         <span className="erp-bar-label">{label(e.key)}</span>
         {e.meter?
          <div className="erp-bar-track"><span className="erp-bar-fill" style={{width:`${Math.max(e.meter.pct?3:0,e.meter.pct)}%`,background:METER_COLORS[i%METER_COLORS.length]}} /></div>
          :<div className="erp-bar-track"><span className="erp-bar-fill" style={{width:'100%',background:'var(--erp-track)'}} /></div>}
         <span className="erp-bar-value">{e.value}</span>
        </div>)}
       </div>
       <p className="text-xs text-gray-500 dark:text-slate-400">Average utilisation across metered resources: <strong className="text-gray-700 dark:text-slate-200">{usageAvg}%</strong>. Contact support to raise a limit.</p>
      </div>
     :<div className="erp-detail-grid">
      {entries.map(([key,value])=><div key={key} className="erp-detail-tile">
       <span className="erp-detail-label">{label(key)}</span>
       <div className="erp-detail-value">{String(value)||'Not provided'}</div>
      </div>)}
     </div>}
    </div>
   </div>

   {tab==='company'&&user?.role==='ADMIN'&&details&&<CompanyGstForm profile={details} onSaved={()=>setNonce(n=>n+1)}/>}

   {tab==='subscription'&&<div className="erp-panel">
    <div className="erp-panel-head">
     <div>
      <h2 className="erp-panel-title">Billing history</h2>
      <p className="erp-panel-sub">{invoices.length?`${invoices.length} invoice${invoices.length===1?'':'s'} · ${inr(invoiceTotal)} total`:'No invoices issued yet'}</p>
     </div>
     <Link className="erp-chip" style={{cursor:'pointer'}} href="/company-support">Request a plan change</Link>
    </div>
    {invoices.length>0&&<div className="overflow-x-auto">
     <table className="min-w-full">
      <thead><tr><th className="px-5 py-3.5 text-left">Invoice</th><th className="px-5 py-3.5 text-center">Amount</th><th className="hidden px-5 py-3.5 text-center sm:table-cell">Tax</th><th className="px-5 py-3.5 text-left">Status</th><th className="hidden px-5 py-3.5 text-center md:table-cell">Paid</th></tr></thead>
      <tbody>{invoices.map((invoice,index)=><tr key={invoice.invoiceNo||index}>
       <td className="px-5 py-4 text-sm font-semibold text-gray-900 dark:text-slate-100">{invoice.invoiceNo||'—'}</td>
       <td className="px-5 py-4 text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100">{invoice.amount?inr(Number(invoice.amount)):'—'}</td>
       <td className="hidden px-5 py-4 text-center text-sm tabular-nums text-gray-500 dark:text-slate-400 sm:table-cell">{invoice.tax?inr(Number(invoice.tax)):'—'}</td>
       <td className="px-5 py-4"><span className={`erp-pill ${/paid|success/i.test(String(invoice.status))?'erp-pill-good':/pending|due/i.test(String(invoice.status))?'erp-pill-warn':'erp-pill-neutral'}`}>{invoice.status||'Unknown'}</span></td>
       <td className="hidden px-5 py-4 text-center text-sm text-gray-500 dark:text-slate-400 md:table-cell">{invoice.paidAt?new Date(invoice.paidAt).toLocaleDateString('en-IN'):'—'}</td>
      </tr>)}</tbody>
     </table>
    </div>}
   </div>}
  </>}
 </section>
}
