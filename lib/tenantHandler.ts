import type {NextRequest} from 'next/server'
import {scope,check,query,transaction,failure,type Context} from './controlDb'
import {tenantActor} from './session'
import {API_AUTH_ONLY,API_ROUTE_RULES,matchRule,actionForMethod} from './routePermissions'
import {can} from './rbac'
import {admitApiRequest,recordApiRequest} from './costProtection'
import type {PoolConnection} from '@/lib/sql-types'

async function authorize(r:NextRequest,c:Context){
 const p=r.nextUrl.pathname
 const clientIp=r.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||r.headers.get('x-real-ip')||'unknown'
 const admission=await admitApiRequest({userId:c.user.id,companyId:c.company.id,clientIp})
 check(admission.allowed,'Too many requests',429)
 recordApiRequest(c.company.id)
 if(API_AUTH_ONLY.includes(p))return
 const rule=matchRule(p,API_ROUTE_RULES)
 check(rule&&!rule.platformOnly&&(!rule.moduleKey||c.modules.includes(rule.moduleKey)))
 let action=actionForMethod(r.method)
 if(!['GET','HEAD'].includes(r.method)){
  if(/^\/api\/(users|roles|admin)\b/.test(p))check(c.user.role==='ADMIN')
  if(r.headers.get('content-type')?.includes('application/json')){
   const raw=await r.clone().text()
   if(raw.trim()){
    const body=JSON.parse(raw)
    check(body&&typeof body==='object'&&!('companyId' in body||'tenantId' in body||'portal' in body||'database' in body))
    if(['submit','approve','reject','post','reverse','cancel','issue','dispatch','receive'].includes(body.action))action=body.action
    if(body.decision)action=body.decision==='APPROVED'?'approve':'reject'
    if(/^\/api\/(stock-issues|stock-transfers|supply-receipts|stock-adjustments|material-returns|purchase-returns)\b/.test(p))check(can(c.user,rule.page,'post'))
   }
  }
  if(p.startsWith('/api/users/')&&r.method==='PUT'){
   const raw=await r.clone().text()
   const body=raw.trim()?JSON.parse(raw):{}
   const [count]=await query("select count(*) n from users where status='ACTIVE' and id<>?",[p.split('/').pop()],c.db)
   if(body.status==='ACTIVE')check(count.n<Number(c.terms.userLimit),'Seat limit reached',409)
  }
  const target=p==='/api/users'?['users','userLimit']:p==='/api/warehouses'?['warehouses','warehouseLimit']:p==='/api/masters/projects'?['projects','projectLimit']:null
  if(target&&r.method==='POST'){
   const [row]=await query("select count(*) n from ?? where status='ACTIVE'",[target[0]],c.db)
   check(row.n<Number(c.terms[target[1]]),'Plan limit reached',409)
  }
  if(r.headers.get('content-type')?.startsWith('multipart/form-data')){
   // Storage usage from document metadata (the bucket is the only file store).
   let used=0
   try{
    const [usage]=await query(`select
      coalesce((select sum(sizeBytes) from receipt_attachments where companyId=?),0)
     +coalesce((select sum(sizeBytes) from ocr_documents where companyId=?),0)
     +coalesce((select sum(d.fileSize) from mrn_documents d join mrn_receipts m on m.id=d.mrnId where m.companyId=?),0)
     +coalesce((select sum(sizeBytes) from gate_entry_attachments where companyId=?),0)
     +coalesce((select sum(sizeBytes) from transaction_documents where companyId=?),0) used`,
     [c.company.id,c.company.id,c.company.id,c.company.id,c.company.id],c.db)
    used=Number(usage.used)
   }catch{
    try{
     const [usage]=await query(`select
      coalesce((select sum(sizeBytes) from receipt_attachments where companyId=?),0)
     +coalesce((select sum(sizeBytes) from ocr_documents where companyId=?),0)
     +coalesce((select sum(d.fileSize) from mrn_documents d join mrn_receipts m on m.id=d.mrnId where m.companyId=?),0)
     +coalesce((select sum(sizeBytes) from gate_entry_attachments where companyId=?),0) used`,
      [c.company.id,c.company.id,c.company.id,c.company.id],c.db)
     used=Number(usage.used)
    }catch{
     const [usage]=await query(`select
      coalesce((select sum(sizeBytes) from receipt_attachments where companyId=?),0)
     +coalesce((select sum(sizeBytes) from ocr_documents where companyId=?),0)
     +coalesce((select sum(d.fileSize) from mrn_documents d join mrn_receipts m on m.id=d.mrnId where m.companyId=?),0) used`,
      [c.company.id,c.company.id,c.company.id],c.db)
     used=Number(usage.used)
    }
   }
   check(used+Number(r.headers.get('content-length'))<=Math.min(2048,Number(c.terms.storageLimitMb))*1048576,'Storage allowance reached',413)
   if(p.startsWith('/api/ocr')){
    const [usage]=await query("select coalesce(sum(greatest(pages,1)),0) n from ocr_documents where createdAt>=date_trunc('month',utc_timestamp())",[],c.db)
    check(usage.n<Number(c.terms.ocrPageLimit),'Page allowance reached',429)
   }
  }
 }
 // /api/documents enforces entity-specific RBAC internally (supports multiple modules).
  if(!p.startsWith('/api/documents')){check(rule,'No route rule for this path',403);check(can(c.user,rule!.page,action),'You do not have permission to do this. Ask your company administrator.',403)}
 // Restoration/reactivation consumes the same active-warehouse allowance as
 // creation. Authorize first, then read under the tenant registry write lock.
 const warehouseActivationId=r.method==='PUT'?p.match(/^\/api\/warehouses\/([^/]+)\/?$/)?.[1]:undefined
 if(warehouseActivationId){
  // The route reads JSON even without a JSON Content-Type header.
  const body=await r.clone().json().catch(()=>null)
  if(String(body?.status??'').toUpperCase()==='ACTIVE'){
   const [current]=await query('select status from warehouses where id=? and companyId=?',[decodeURIComponent(warehouseActivationId),c.company.id],c.db)
   if(current&&String(current.status??'').toUpperCase()!=='ACTIVE'){
    const [count]=await query("select count(*) n from warehouses where companyId=? and status='ACTIVE'",[c.company.id],c.db)
    check(count.n<Number(c.terms.warehouseLimit),'Plan limit reached',409)
   }
  }
 }
 if(p==='/api/analytics/dmr')check(c.modules.includes('dmr'))
 if(p.includes('/attachments')){
  // attachments are gated by the owning module's route rule (not hardcoded)
  check(rule?.moduleKey ? c.modules.includes(rule.moduleKey) : false)
 }
 if(p.startsWith('/api/files/'))check(can(c.user,rule.page,'view'))
}

// Hold the registry row through each write. Suspension, quota allocation and
// snapshots serialize on that same row. ERP transactions retain their own DB.
export function tenantHandler<T={params:Promise<Record<string,string>>}>(fn:(r:NextRequest,params:T)=>Promise<Response>){
 return async (r:NextRequest,params:T)=>{
  const started=performance.now()
  let authMs=0,admissionMs=0,handlerMs=0
  try{
   const run=async(conn?:PoolConnection)=>{
    const authStart=performance.now()
    const c=await tenantActor(r,conn)
    authMs=performance.now()-authStart
    return scope.run(c,async()=>{
     const admissionStart=performance.now()
     await authorize(r,c)
     admissionMs=performance.now()-admissionStart
     const handlerStart=performance.now()
     const response=await fn(r,params)
     handlerMs=performance.now()-handlerStart
     return response
    })
   }
   const response=await (['GET','HEAD'].includes(r.method)?run():transaction(run))
   // Diagnostics for authenticated requests: durations only, never identifiers,
   // SQL, tokens or other company data. Instrumentation must not break a download.
   try { response.headers.append('Server-Timing', `auth;dur=${authMs.toFixed(1)}, admission;dur=${admissionMs.toFixed(1)}, handler;dur=${handlerMs.toFixed(1)}, total;dur=${(performance.now()-started).toFixed(1)}`) } catch { /* immutable response headers */ }
   return response
  }catch(e){return failure(e)}
 }
}

