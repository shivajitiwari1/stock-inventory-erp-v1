import {audit,query,check,poolCount} from './controlDb'
import {entitlements,activeSQL} from './session'
import {dependencies,core,submoduleGroups} from './modules'
import {refresh} from './metrics'
import {registrationProjectName} from './registrationMeta'

type RegistrationRow={companyName:string;notes?:unknown;[key:string]:unknown}
function registrationRow({notes,companyName,...rest}:RegistrationRow){
 return {companyName,projectName:registrationProjectName(notes,companyName),...rest}
}


const registry=" from companies c join registry r on r.companyId=c.id left join subscriptions s on s.companyId=c.id and s.status not in ('REPLACED','CANCELLED') "
const fields="select c.id,c.code,c.name,c.status,c.createdAt,r.adminName,r.adminEmail,r.provisioning,r.schemaVersion,r.migrated,r.measured,r.purgeAfter,r.held,r.requested,s.plan,s.id subscriptionId,s.versionId,s.status subscription,s.expiresAt,s.startedAt,s.cycle,s.terms"
const events="select id,requestId,actor,companyId,action,reason,outcome,created from events "
const plans="select id,planKey,state,created,terms from versions order by created desc limit 100"
const invoices="select p.id,p.companyId,c.name,s.plan,p.invoiceNo,p.amount,p.tax,p.currency,p.reference,p.status,p.createdAt,p.paidAt from payments p join companies c on c.id=p.companyId join subscriptions s on s.id=p.relatedSubscriptionId "
const jobs="select id,companyId,kind,state,created,completed from recovery_jobs "
export const sections:Record<string,RegExp>={website:/^(hero\.|announcement\.)/,branding:/^(brand\.|seo\.)/,content:/^(legal\.|faqs$)/}
function resources(){
 return {freeDiskMB:null,openPools:poolCount(),maxPools:50,connectionsPerTenant:0,controlConnections:Number(process.env.DB_POOL_MAX??5),workerConcurrency:1}
}
async function summary(){
 const [counts]=await query(`select count(*) registered,
 coalesce(sum(case when status='ACTIVE' then 1 else 0 end),0) activeCompanies,
 coalesce(sum(case when status='SUSPENDED' then 1 else 0 end),0) suspended,
 coalesce(sum(case when status='ARCHIVED' then 1 else 0 end),0) archivedCompanies,
 (select count(*) from registrations where status in ('PENDING','CLARIFY')) registrations,
 (select count(*) from support_tickets where status not in ('RESOLVED','CLOSED')) openTickets,
 (select coalesce(sum(amount+tax),0) from payments where status='VERIFIED') receiptsINR,
 (select coalesce(sum(amount+tax),0) from payments where status='PENDING') outstandingINR,
 (select count(*) from registry where provisioning<>'READY') provisioningAlerts,
 (select count(*) from registry where backupId is null) withoutBackup from companies`)
 const [sub]=await query("select count(*) currentContracts,coalesce(sum(case when s.status='ACTIVE' then 1 else 0 end),0) activeSubscriptions,coalesce(sum(case when s.expiresAt<=utc_timestamp()+interval 30 day then 1 else 0 end),0) expiring,coalesce(sum(case when s.status='TRIAL' then 1 else 0 end),0) trials,coalesce(sum(case when s.status='ACTIVE' then s.pricePerMonth else 0 end),0) contractedMRRinINR"+registry+'where '+activeSQL)
 return {...counts,...sub}
}
function monthSeries(months=6){
 const out:{key:string;label:string}[]=[]
 const now=new Date()
 for(let i=months-1;i>=0;i--){
  const d=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-i,1))
  out.push({key:d.toISOString().slice(0,7),label:d.toLocaleString('en-US',{month:'short',timeZone:'UTC'})})
 }
 return out
}
async function revenueTrend(){
 const months=monthSeries(6)
 const rows=await query<{period:string;verified:string|number;pending:string|number}>(
  `select date_format(coalesce(paidAt,createdAt),'%Y-%m') period,
   coalesce(sum(case when status='VERIFIED' then amount+tax else 0 end),0) verified,
   coalesce(sum(case when status='PENDING' then amount+tax else 0 end),0) pending
   from payments where coalesce(paidAt,createdAt)>=? group by period order by period`,
  [months[0].key+'-01']
 )
 return months.map(m=>{
  const r=rows.find(x=>x.period===m.key)
  return {month:m.label,period:m.key,verified:Number(r?.verified||0),pending:Number(r?.pending||0)}
 })
}
export async function platformRead(page:string,id:string,tab:string,params:URLSearchParams,actor:string){
 const offset=Math.min(5000,Math.max(0,Math.floor(Number(params.get('page'))||1)-1)*20)
 const term='%'+(params.get('q')||'').slice(0,80)+'%'
 const status=params.get('status')||'',plan=params.get('plan')||''
 if(id){
  const [row]=await query(fields+',r.namespace,r.adminId,r.metrics,c.legalName,c.address,c.city,c.country,c.gstin,r.backupId'+registry+'where c.id=?',[id])
  check(row,'Company not found',404)
  const {namespace,metrics,terms,...company}=row
  await audit(actor,'view.'+tab,id)
  if(tab==='dashboard'){
   if(row.provisioning!=='READY'||row.status!=='ACTIVE')return {company,fenced:true,summary:null}
   return {company,summary:await refresh(id,namespace)}
  }
  if(tab==='security')return {company,rows:await query(events+'where companyId=? order by id desc limit 40',[id])}
  if(tab==='backup')return {company,rows:await query(jobs+'where companyId=? order by created desc limit 20',[id])}
  const parsed=terms?JSON.parse(terms):null
  if(tab==='subscription')return {company,terms:parsed,versions:await query(plans),rows:await query(invoices+'where p.companyId=? order by p.createdAt desc limit 20',[id])}
  const access=parsed?await entitlements(id,parsed):null
  return {company,access,summary:metrics?JSON.parse(metrics):null}
 }
 if(page==='dashboard'){
  const [sm,trend,recent,renewals,pending,tickets,usage]=await Promise.all([
   summary(),
   revenueTrend(),
   query('select id,name,code,status,createdAt from companies order by createdAt desc limit 5'),
   query('select c.id,c.name,s.plan,s.expiresAt'+registry+'where '+activeSQL+' and s.expiresAt is not null order by s.expiresAt limit 5'),
   query<RegistrationRow>("select companyName,notes,planKey,createdAt from registrations where status='PENDING' order by createdAt limit 5").then(rows=>rows.map(registrationRow)),
   query('select subject,status,updatedAt from support_tickets order by updatedAt desc limit 5'),
   query("select c.name,r.measured,json_value(r.metrics,'$.storageBytes') storageBytes,json_value(r.metrics,'$.ocrPages') ocrPages,json_value(r.metrics,'$.queuedOCR') queuedOCR from registry r join companies c on c.id=r.companyId limit 20"),
  ])
  return {summary:sm,revenueTrend:trend,resources:resources(),recent,renewals,pending,tickets,usage}
 }
 if(['companies','suspended','archived','access','subscriptions'].includes(page)){
  const state=page==='suspended'?'SUSPENDED':page==='archived'?'ARCHIVED':status
  const rows=await query(fields+registry+"where (c.name like ? or c.code like ? or r.adminEmail like ?) and (?='' or c.status=?) and (?='' or s.plan=?) order by "+(params.get('sort')==='name'?'c.name':'c.createdAt desc')+',c.id limit 20 offset ?',[term,term,term,state,state,plan,plan,offset])
  const results=[]
  for(const {terms,...row} of rows)results.push({...row,enabled:terms?(await entitlements(row.id,JSON.parse(terms))).modules.length:null})
  return {rows:results}
 }
 if(page==='modules'){
  const companies=await query('select c.id,s.terms'+registry+'where '+activeSQL)
  const all=await Promise.all(companies.map(c=>entitlements(c.id,JSON.parse(c.terms))))
  const disabled=await query("select name from policies where value='1' and name like 'disabled.%'")
  const catalog=await query('select planKey,modulesJson from site_plans where isActive=1')
  const labelByKey=new Map(submoduleGroups.flatMap(g=>g.modules).map(m=>[m.key,m.label]))
  const moduleRows=Object.entries(dependencies).map(([key,requires])=>({key,name:labelByKey.get(key)??key,requires:requires.join(', '),core:core.includes(key),available:!disabled.some(d=>d.name==='disabled.'+key),companies:all.filter(c=>c.modules.includes(key)).length,plans:catalog.filter(p=>JSON.parse(p.modulesJson).includes(key)).map(p=>p.planKey).join(', ')}))
  const rows=moduleRows.flatMap(row=>{
   const subs=submoduleGroups.flatMap(g=>g.modules).find(m=>m.key===row.key)?.submodules??[]
   return [row,...subs.map(s=>({key:s.key,name:'↳ '+s.label,requires:row.key,core:row.core,available:!disabled.some(d=>d.name==='disabled.'+s.key),companies:all.filter(c=>c.modules.includes(s.key)).length,plans:row.plans}))]
  })
  return {rows}
 }
 if(page==='registrations')return {rows:(await query<RegistrationRow>('select id,companyName,notes,companyCode,adminName,email,industry,mobile,planKey,status,consentAt,reviewedAt,createdAt from registrations order by createdAt desc limit 20 offset ?',[offset])).map(({notes,companyName,...rest})=>({...rest,companyName,projectName:registrationProjectName(notes,companyName)}))}
 if(page==='plans')return {rows:await query(plans)}
 if(page==='billing'){
  const rawFrom=params.get('from')||''
  const from=/^\d{4}-\d{2}-\d{2}$/.test(rawFrom)?rawFrom:'1970-01-01'
  return {summary:await summary(),rows:await query(invoices+"where c.name like ? and (?='' or p.status=?) and (?='' or s.plan=?) and p.createdAt>=? order by p.createdAt desc limit 20 offset ?",[term,status,status,plan,plan,from,offset])}
 }
 if(page==='support'){
  const rows=await query('select t.id,c.name,t.subject,t.category,t.priority,t.description,t.status,t.assigned,t.updatedAt from support_tickets t join companies c on c.id=t.companyId order by t.updatedAt desc limit 20 offset ?',[offset])
  return {rows,messages:rows.length?await query('select ticket,actor,body,internal,created from messages where ticket in (?) order by created limit 300',[rows.map(x=>x.id)]):[]}
 }
 if(page==='demos'||page==='enquiries')return {rows:await query('select * from ?? order by createdAt desc limit 20 offset ?',[page==='demos'?'demo_requests':'contact_messages',offset])}
 if(sections[page]){
  const rows=await query('select contentKey,contentValue from site_content')
  const drafts=await query("select id,contentKey,contentValue,state from drafts where state='DRAFT' order by created desc limit 100")
  return {rows:rows.filter(r=>sections[page].test(r.contentKey)).map(r=>({...r,draft:drafts.find(d=>d.contentKey===r.contentKey)}))}
 }
 if(page==='audit')return {rows:await query(events+'where action like ? order by id desc limit 20 offset ?',[term,offset]),sessions:await query("select actor,verified,touched,expires from sessions where audience='platform' and expires>utc_timestamp() limit 25")}
 if(page==='settings')return {rows:await query("select name,value from policies where name not like 'disabled.%'")}
 if(page==='backups')return {rows:await query(jobs+'order by created desc limit 20 offset ?',[offset]),policy:await query("select value from policies where name='backupInterval'")}
 if(page==='health')return {resources:resources(),rows:await query('select c.name,r.provisioning,r.schemaVersion,r.migrated,r.measured,r.metrics from companies c join registry r on r.companyId=c.id order by c.name limit 20 offset ?',[offset])}
 return {}
}

