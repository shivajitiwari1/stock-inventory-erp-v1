import {tenantHandler} from '@/lib/tenantHandler'
import {context,query,check} from '@/lib/controlDb'
import {refresh} from '@/lib/metrics'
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

