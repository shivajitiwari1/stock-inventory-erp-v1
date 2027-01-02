import {tenantHandler} from '@/lib/tenantHandler'
import {context,query,check} from '@/lib/controlDb'
import {refresh} from '@/lib/metrics'
import {gstLocation} from '@/lib/states'
import {writeAuditLog,diffFields,getAuditUser,getClientIp} from '@/lib/auditLog'
export const GET=tenantHandler(async()=>{
 const {user,company,modules,terms,db,namespace}=context()
 check(user.role==='ADMIN'||user.permissions?.settings?.view)
 const [profile]=await query('select legalName,address,city,state,country,gstin,phone,email from companies where id=?',[company.id],db)
 const {id,name,code,status,plan,subscription,expiresAt,startedAt,cycle}=company
 const metrics=await refresh(id,namespace)
 const invoices=await query('select invoiceNo,amount,tax,currency,status,paidAt from payments where companyId=? order by createdAt desc limit 20',[id])
 return Response.json({profile:{...profile,name,code,status,plan},subscription:{plan,subscription,cycle,startedAt,expiresAt,modules:modules.join(', ')},usage:{
 users:metrics.activeUsers+' / '+terms.userLimit,warehouses:metrics.warehouses+' / '+terms.warehouseLimit,projects:metrics.projects+' / '+terms.projectLimit,storageMB:(metrics.storageBytes/1048576).toFixed(2)+' / '+terms.storageLimitMb,ocrPages:metrics.ocrPages+' / '+terms.ocrPageLimit},invoices})
})


// The company administrator records what GST and printed documents need. Plan, code and status stay with Super Admin.
export const PUT=tenantHandler(async r=>{
 const {user,company,db}=context()
 check(user.role==='ADMIN','Only the company administrator can change company details',403)
 const body=await r.json()
 const place=gstLocation(body)
 if('error' in place)return Response.json({error:place.error},{status:400})
 const text=(key:string,max:number)=>String(body[key]??'').trim().slice(0,max)||null
 const next={legalName:text('legalName',200),address:text('address',500),city:text('city',100),state:place.state,gstin:place.gstin}
 const [before]=await query('select legalName,address,city,state,gstin from companies where id=?',[company.id],db)
 await query('update companies set legalName=?,address=?,city=?,state=?,gstin=? where id=?',[next.legalName,next.address,next.city,next.state,next.gstin,company.id],db)
 const changes=diffFields(before,next,Object.keys(next))
 if(changes){
  const {userId,userName}=await getAuditUser(r)
  await writeAuditLog({action:'UPDATE',entityType:'company',entityId:company.id,changes,userId,userName,ipAddress:getClientIp(r)})
 }
 return Response.json({profile:next})
})
