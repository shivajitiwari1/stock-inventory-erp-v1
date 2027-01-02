import {randomUUID,randomBytes} from 'node:crypto'
import type {PoolConnection,RowDataPacket} from '@/lib/sql-types'
import {check,query,tenantDB,transaction,audit} from './controlDb'
import {entitlements,hash,token,activeSQL} from './session'
import {dependencies,core,effective,lostModules,SUBMODULE_KEYS,submoduleParent} from './modules'
import {sections} from './platformRead'
import {hashPassword,verifyPassword} from './auth'
import {rateLimit} from './rateLimit'
import {newNamespace,provisionTenantSchema,bootstrapTenant} from '@/services/tenantProvisioning'
import {encodeRegistrationMeta,registrationProjectName} from './registrationMeta'

type Input=Record<string,string>
function text(value:unknown,max=200){
 check(typeof value==='string'&&value.trim().length&&value.length<=max&&!/[<>\x00-\x08]/.test(value),'Enter valid plain text',400)
 return value.trim()
}
function number(value:string,max=100000){
 check(/^\d+$/.test(value)&&Number(value)<=max,'Invalid allowance',400)
 return Number(value)
}
function money(value:string){
 check(/^\d{1,9}(\.\d{1,2})?$/.test(value),'Invalid amount',400)
 return value
}
function plan(b:Input){
 const planKey=text(b.planKey,20).toUpperCase()
 check(/^[A-Z][A-Z0-9_]+$/.test(planKey)&&planKey!=='DEVELOPMENT')
 const included=[...new Set([...core,...text(b.modules,500).split(',').map(k=>k.trim())])]
 check(included.every(k=>Object.hasOwn(dependencies,k)&&dependencies[k].every(d=>included.includes(d))),'Missing or invalid module dependencies',400)
 check(Number(money(b.gstPercent))<=100)
 return {name:text(b.name,100),planKey,currency:'INR',monthlyPrice:money(b.monthlyPrice),annualPrice:money(b.annualPrice),gstPercent:b.gstPercent,trialDays:number(b.trialDays,90),modulesJson:JSON.stringify(included),featuresJson:JSON.stringify(included),userLimit:number(b.userLimit,500),warehouseLimit:number(b.warehouseLimit,100),projectLimit:number(b.projectLimit,500),storageLimitMb:number(b.storageLimitMb,2048),ocrPageLimit:number(b.ocrPageLimit,5000),supportTier:text(b.supportTier,40)}
}
async function reset(c:RowDataPacket,actor:string){
 check(c.status==='ACTIVE'&&c.provisioning==='READY'&&(await rateLimit('reset:'+actor,5,3600000)).ok)
 const db=await tenantDB(c.id,c.namespace),conn=await db.getConnection()
 try{
  await conn.beginTransaction()
  const [u]=await query("select u.id from users u join company_memberships m on m.companyId=u.companyId and m.userId=u.id where u.id=? and u.companyId=? and u.email=? and m.isCompanyAdmin=1 and m.status='ACTIVE' and u.status='ACTIVE' for update",[c.adminId,c.id,c.adminEmail],conn)
  check(u)
  const secret=token()
  await query("update password_resets set usedAt=utc_timestamp() where userId=? and usedAt is null",[u.id],conn)
  await query("insert into password_resets(id,userId,tokenHash,expiresAt) values(uuid(),?,?,utc_timestamp()+interval 15 minute)",[u.id,hash(secret)],conn)
  await query("update users set sessionVersion=sessionVersion+1 where id=?",[u.id],conn)
  await conn.commit()
  return secret
 }catch(e){await conn.rollback();throw e}finally{conn.release()}
}
async function changeAccess(b:Input,id:string,db:PoolConnection){
 const k=text(b.key,80)
 const isSub=SUBMODULE_KEYS.has(k)
 const parent=isSub?submoduleParent(k):null
 check(((Object.hasOwn(dependencies,k)||isSub)&&!core.includes(k)&&!(isSub&&parent&&core.includes(parent)))&&['enable','disable','inherit'].includes(b.mode))
 const global=b.action==='global'
 const rows=await query("select r.companyId,r.namespace,s.terms from registry r join subscriptions s on r.companyId=s.companyId where s.status not in ('REPLACED','CANCELLED') and (?='' or r.companyId=?) for update",[id,id],db)
 check(global||rows.length===1)
 for(const row of rows){
  const {included,overrides,blocked,modules}=await entitlements(row.companyId,JSON.parse(row.terms),db)
  if(global){
   if(b.mode==='enable')blocked.splice(0,blocked.length,...blocked.filter(x=>x!==k))
   else blocked.push(k)
  }else if(b.mode==='inherit')delete overrides[k]
  else overrides[k]=b.mode==='enable'
  const next=effective(included,overrides,blocked)
  if(isSub){
   check(b.mode!=='enable'||global||!parent||next.includes(parent),'Parent module unavailable',409)
  }else{
   check(b.mode!=='enable'||global||next.includes(k),'Module or dependency unavailable',409)
   check(!lostModules(modules,next,k).length,'Disable dependent modules first',409)
  }
  if(!isSub&&modules.includes(k)&&!next.includes(k)){
   const tenant=await tenantDB(row.companyId,row.namespace)
   const table:Record<string,string>={ocr:'ocr_jobs',mreq:'mreq_requests',pr:'purchase_requisitions',po:'purchase_orders',grn:'grn_receipts',rfq:'rfqs',transfers:'stock_transfers',mis:'stock_issues',mrtn:'material_returns',invoices:'supplier_invoices',counts:'stock_counts',quality:'quality_inspections',adjustments:'stock_adjustments','purchase-returns':'purchase_returns','gate-entry':'gate_entries'}
   if(table[k]){
    const [pending]=await query("select count(*) n from ?? where status not in ('CANCELLED','CLOSED','COMPLETED','POSTED','REJECTED','FAILED','DONE')",[table[k]],tenant)
    check(!pending.n,'Complete outstanding work first',409)
   }
  }
 }
 if(global){
  check(b.mode!=='inherit')
  await query('insert into policies(name,value) values(?,?) on conflict (name) do update set value=excluded.value',['disabled.'+k,b.mode==='disable'?'1':'0'],db)
 }else if(b.mode==='inherit')await query('delete from company_modules where companyId=? and moduleKey=?',[id,k],db)
 else await query('insert into company_modules(id,companyId,moduleKey,enabled) values(uuid(),?,?,?) on conflict (companyId,moduleKey) do update set enabled=excluded.enabled',[id,k,b.mode==='enable'],db)
}
async function assign(c:RowDataPacket,b:Input,db:PoolConnection){
 const [v]=await query("select * from versions where id=? and state='PUBLISHED' for update",[b.target],db)
 check(v&&!c.requested&&['ACTIVE','SUSPENDED'].includes(c.status)&&['TRIAL','COMPLIMENTARY','PENDING_PAYMENT'].includes(b.mode))
 const terms=JSON.parse(v.terms)
 const annual=b.cycle==='ANNUAL',amount=annual?terms.annualPrice:terms.monthlyPrice
 check(terms.userLimit&&terms.warehouseLimit&&terms.modulesJson!=='[]'&&(!terms.isCustom||terms.storageLimitMb!==null),'Configure finite allowances first',409)
 if(b.mode==='TRIAL')check(terms.trialDays>0)
 if(b.mode==='PENDING_PAYMENT')check(Number(amount)>0,'Enter a positive published price first',400)
 const sid=randomUUID()
 await query("update subscriptions set status='REPLACED' where companyId=? and status not in ('REPLACED','CANCELLED')",[c.id],db)
 await query("insert into subscriptions(id,companyId,plan,status,terms,versionId,cycle,pricePerMonth,startedAt,expiresAt) values(?,?,?,?,?,?,?,cast(? as decimal(18,2))/?,utc_timestamp(),timestampadd(month,?,utc_timestamp()))",[sid,c.id,v.planKey,b.mode,v.terms,v.id,annual?'ANNUAL':'MONTHLY',amount,annual?12:1,annual?12:1],db)
 if(b.mode==='TRIAL')await query('update subscriptions set expiresAt=timestampadd(day,?,startedAt) where id=?',[terms.trialDays,sid],db)
 if(b.mode==='PENDING_PAYMENT')await query("insert into payments(id,companyId,invoiceNo,amount,tax,relatedSubscriptionId,createdAt) values(uuid(),?,uuid(),?,round(cast(? as decimal(18,2))*cast(? as decimal(5,2))/100,2),?,utc_timestamp())",[c.id,amount,amount,terms.gstPercent,sid],db)
 await query('update companies set plan=? where id=?',[v.planKey,c.id],db)
}
async function approval(b:Input,actor:string,db:PoolConnection){
 await query("select value from policies where name='registration' for update",[],db)
 const [reg]=await query("select * from registrations where id=? and status in ('PENDING','CLARIFY') for update",[b.target],db)
 check(reg,'Application already reviewed',409)
 const projectName=registrationProjectName(reg.notes,reg.companyName)
 const approval=b.action==='approve'
 let id=null
 if(approval){
  const [quota]=await query('select count(*) n from registry',[],db)
  const [v]=await query("select * from versions where id=? and state='PUBLISHED'",[reg.versionId],db)
  check(quota.n<8&&v&&reg.consentAt&&b.confirm===reg.companyCode,'Review quota, plan, consent and code',409)
  const terms=JSON.parse(v.terms)
  check(terms.trialDays&&terms.userLimit&&terms.warehouseLimit&&terms.storageLimitMb&&terms.modulesJson!=='[]','Plan requires configured trial and limits',409)
  id='co_'+randomBytes(12).toString('hex')
  const namespace=newNamespace(reg.companyCode)
  await query("insert into companies(id,code,name,plan,address,country,gstin) values(?,?,?,?,?,?,?)",[id,reg.companyCode,reg.companyName,v.planKey,reg.address,reg.country,reg.gstin],db)
  await query("insert into registry(companyId,namespace,adminName,adminEmail) values(?,?,?,?)",[id,namespace,reg.adminName,reg.email],db)
  await query("insert into subscriptions(id,companyId,plan,terms,versionId,status,startedAt,expiresAt) values(uuid(),?,?,?,?,'TRIAL',utc_timestamp(),timestampadd(day,?,utc_timestamp()))",[id,v.planKey,v.terms,v.id,terms.trialDays],db)
  await provisionTenantSchema(db,id,namespace)
  await bootstrapTenant(db,id,namespace,{
    companyId:id,companyCode:reg.companyCode,companyName:reg.companyName,
    projectName,
    adminName:reg.adminName,adminEmail:reg.email,passwordHash:reg.passwordHash,plan:v.planKey,
    modules: JSON.parse(terms.modulesJson), gstin: reg.gstin, address: reg.address, country: reg.country ?? undefined,
  })
  const [admin]=await query<{id:string}>('select id from users where companyId=? and email=? limit 1',[id,reg.email],db.withSchema('erp_tenant_'+namespace))
  check(admin,'Tenant administrator missing',500)
  await query("update registry set provisioning='READY',schemaVersion=23,migrated=utc_timestamp(),adminId=? where companyId=?",[admin.id,id],db)
 }
 await query("update registrations set companyId=?,status=?,notes=?,reviewedBy=?,reviewedAt=utc_timestamp() where id=?",[id,approval?'APPROVED':b.action==='reject'?'REJECTED':'CLARIFY',encodeRegistrationMeta(projectName,b.reason),actor,reg.id],db)
}
export async function platformWrite(page:string,id:string,b:Input,actor:string){
 const action=b.action
 const reason=text(b.reason,400)
 const target=b.target?text(b.target,64):null
 return transaction(async db=>{
  const run=(sql:string,args:unknown[]=[])=>query(sql,args,db)
  let secret,previous,companyId=id||null
  if(id){
   const [c]=await run("select c.id,c.code,c.status,r.* from companies c join registry r on r.companyId=c.id where c.id=? for update",[id])
   check(c&&c.provisioning==='READY','Company is not ready for this action',400)
   check(String(b.confirm||'').trim().toUpperCase()===String(c.code||'').toUpperCase(),'Confirm the selected company code',400)
   previous=c.status
   if(['suspend','reactivate','revoke','reset','archive'].includes(action)){
    if(action==='suspend'){
     check(c.status==='ACTIVE')
     await run("update companies set status='SUSPENDED' where id=?",[id])
    }
    if(action==='reactivate'){
     check(c.status==='SUSPENDED'&&!c.requested)
     const [valid]=await run("select c.id from companies c join registry r on r.companyId=c.id join subscriptions s on s.companyId=c.id where c.id=? and "+activeSQL.replace("c.status='ACTIVE'","c.status='SUSPENDED'"),[id])
     check(valid,'Renew the subscription before reactivation',409)
     await run("update companies set status='ACTIVE' where id=?",[id])
    }
    if(action==='reset'){check(target===c.adminId);secret=await reset(c,actor)}
    if(action==='archive'){
     check(!c.held&&!c.requested&&['SUSPENDED','ACTIVE'].includes(c.status)&&text(b.authority,160))
     await run("update companies set status='SUSPENDED' where id=?",[id])
     await run('update registry set requested=utc_timestamp(),generation=generation+1,purgeAfter=null where companyId=?',[id])
    }
    await run("update registry set epoch=epoch+1 where companyId=?",[id])
    await run("delete from sessions where companyId=?",[id])
   }
   if(action==='deleteCompany'){
    check(process.env.NODE_ENV!=='production','Permanent deletion is disabled in production. Suspend the company instead.',403)
    check(c.status==='SUSPENDED','Suspend the company before deleting it',409)
    check(!c.held,'Release the retention hold before deleting',409)
    check(b.confirmDelete==='DELETE','Type DELETE to confirm permanent deletion',400)
    await run('delete from messages where ticket in (select id from support_tickets where companyId=?)',[id])
    await run('delete from support_tickets where companyId=?',[id])
    await run('delete from payments where companyId=?',[id])
    await run('delete from subscriptions where companyId=?',[id])
    await run('delete from company_modules where companyId=?',[id])
    await run('delete from recovery_jobs where companyId=?',[id])
    await run('delete from sessions where companyId=?',[id])
    await run('update registrations set companyId=null where companyId=?',[id])
    await run('delete from registry where companyId=?',[id])
    await run('delete from companies where id=?',[id])
   }
   if(action==='hold'||action==='release')await run('update registry set held=? where companyId=?',[action==='hold',id])
   if(action==='cancelArchive'){
    check(c.requested&&c.status==='SUSPENDED')
    await run('update registry set requested=null,purgeAfter=null,generation=generation+1 where companyId=?',[id])
   }
   if(['restore','backup','archive'].includes(action)){
    check(action==='restore'?c.status==='ARCHIVED'&&c.backupId:c.status!=='ARCHIVED')
    check(!(await run("select id from recovery_jobs where companyId=? and state='QUEUED'",[id])).length,'Job already queued',409)
    await run("insert into recovery_jobs(id,companyId,kind,state,generation) select uuid(),companyId,?,'QUEUED',generation from registry where companyId=?",[action==='restore'?'RESTORE':action==='archive'||c.requested?'ARCHIVE':'BACKUP',id])
   }
   if(action==='override'){check(c.status==='ACTIVE');await changeAccess(b,id,db)}
   if(action==='assign')await assign(c,b,db)
   if(action==='cancel'){
    check(!c.requested)
    await run("update subscriptions set status='CANCELLED' where companyId=? and status<>'REPLACED'",[id])
    await run('update registry set epoch=epoch+1 where companyId=?',[id])
   }
  }else if(action==='global')await changeAccess(b,'',db)
  else if(page==='registrations')await approval(b,actor,db)
  else if(action==='password'){
   const [p]=await run('select password from principals where id=? for update',[actor])
   check(await verifyPassword(b.currentPassword,p.password)&&typeof b.newPassword==='string'&&b.newPassword.length>=12&&Buffer.byteLength(b.newPassword)<=72&&b.currentPassword!==b.newPassword,'Check your current and new passwords',400)
   await run('update principals set password=?,version=version+1 where id=?',[await hashPassword(b.newPassword),actor])
   await run('delete from sessions where actor=?',[actor])
  }else if(action==='revokePlatform')await run("delete from sessions where audience in ('platform','challenge') and actor=?",[actor])
  else if(action==='configure'||action==='schedule'){
   const key=action==='schedule'?'backupInterval':'registration'
   check((key==='registration'?['open','closed']:['0','1','7']).includes(b.value))
   await run('update policies set value=? where name=?',[b.value,key])
  }else if(action==='draft'){
   const terms=plan(b)
   await run("insert into versions(id,planKey,terms,state) values(uuid(),?,?,'DRAFT')",[terms.planKey,JSON.stringify(terms)])
  }else if(action==='publish'||action==='archivePlan'){
   const [v]=await run('select * from versions where id=? for update',[target])
   check(v)
   if(action==='publish'){
    check(v.state==='DRAFT')
    const terms=JSON.parse(v.terms)
    const blocked=await run("select name from policies where name like 'disabled.%' and value='1'")
    check(!blocked.some(x=>JSON.parse(terms.modulesJson).includes(x.name.slice(9))))
    await run("update versions set state='ARCHIVED' where planKey=? and state='PUBLISHED'",[v.planKey])
    const keys=Object.keys(terms)
    await run('insert into site_plans(id,versionId,??) values(uuid(),?,?) on conflict (planKey) do update set versionId=excluded.versionId,isActive=1,'+keys.map(k=>k+'=excluded.'+k).join(','),[keys,v.id,Object.values(terms)])
    await run("update versions set state='PUBLISHED' where id=?",[v.id])
   }else{
    await run("update versions set state='ARCHIVED' where id=?",[v.id])
    await run('update site_plans set isActive=0 where versionId=?',[v.id])
   }
  }else if(page==='billing'){
   const [p]=await run("select p.* from payments p join subscriptions s on s.id=p.relatedSubscriptionId where p.id=? and p.status='PENDING' and s.status='PENDING_PAYMENT' and s.expiresAt>utc_timestamp() for update",[target])
   check(p,'Invoice no longer payable',409)
   companyId=p.companyId
   const paid=action==='verify'
   check(!(await run('select id from payments where reference=? and id<>?',[text(b.reference,100),target])).length,'This payment reference is already recorded',409)
   await run("update payments set status=?,reference=?,verifier=?,paidAt=case when ?::int<>0 then utc_timestamp() else null end where id=?",[paid?'VERIFIED':'REJECTED',text(b.reference,100),actor,paid,target])
   if(paid)await run("update subscriptions set status='ACTIVE' where id=?",[p.relatedSubscriptionId])
  }else if(page==='support'){
   const [ticket]=await run('select * from support_tickets where id=? for update',[target])
   check(ticket)
   companyId=ticket.companyId
   previous=ticket.status
   const transitions:Record<string,string[]>={OPEN:['ASSIGNED'],ASSIGNED:['IN_PROGRESS'],IN_PROGRESS:['WAITING_FOR_CUSTOMER','RESOLVED'],WAITING_FOR_CUSTOMER:['IN_PROGRESS'],RESOLVED:['CLOSED','IN_PROGRESS'],CLOSED:['OPEN']}
   if(action==='transition'){
    check(transitions[ticket.status]?.includes(b.mode),'Invalid transition',409)
    await run("update support_tickets set status=?,assigned=?,resolvedAt=case when ?='RESOLVED' then utc_timestamp() else resolvedAt end where id=?",[b.mode,actor,b.mode,target])
   }
   if(action!=='transition'||b.mode==='RESOLVED')await run('insert into messages(id,ticket,actor,body,internal) values(uuid(),?,?,?,?)',[target,actor,text(b.body,3000),action==='note'])
  }else if(action==='contact'){
   check(['CONTACTED','QUALIFIED','CLOSED'].includes(b.mode))
   if(page==='demos')await run('update demo_requests set status=?,scheduled=? where id=?',[b.mode,b.scheduled||null,target])
   else await run('update contact_messages set status=? where id=?',[b.mode,target])
  }else if(sections[page]){
   check(target&&sections[page].test(target))
   const [published]=await run('select contentKey from site_content where contentKey=? for update',[target])
   check(published)
   if(action==='save'){
    const value=text(b.body,10000)
    if(target==='faqs'){
     const faq=JSON.parse(value)
     check(Array.isArray(faq)&&faq.every(i=>typeof i.q==='string'&&typeof i.a==='string'))
    }
    await run("insert into drafts(id,contentKey,contentValue,state) values(uuid(),?,?,'DRAFT')",[target,value])
   }else{
    if(target.startsWith('legal.'))check(b.confirm==='OWNER REVIEWED','Owner review required',409)
    const [draft]=await run("select contentValue from drafts where contentKey=? and state='DRAFT' and id=?",[target,b.version])
    check(draft)
    await run('update site_content set contentValue=?,updatedBy=? where contentKey=?',[draft.contentValue,actor,target])
    await run("update drafts set state='PUBLISHED' where id=?",[b.version])
    await run("update drafts set state='SUPERSEDED' where contentKey=? and state='DRAFT'",[target])
   }
  }else check(false)
  await audit(actor,action,companyId,reason,{target,previous,mode:b.mode,key:b.key,authority:b.authority},'OK',db)
  return {ok:true,secret}
 })
}

