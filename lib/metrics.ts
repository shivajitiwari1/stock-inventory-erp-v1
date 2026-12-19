import {query,tenantDB} from './controlDb'
import type {PoolConnection} from '@/lib/sql-types'
// Fixed projections only. No user-selected SQL, predicates or business rows.
export async function refresh(id:string,namespace:string,conn?:PoolConnection){
 const db=await tenantDB(id,namespace)
 const [counts]=await query(`select
 (select count(*) from users where status='ACTIVE') activeUsers,
 (select count(*) from products) materials,
 (select count(*) from warehouses where status='ACTIVE') warehouses,
 (select count(*) from projects where status='ACTIVE') projects,
 (select count(*) from purchase_orders where status in ('ISSUED','PARTIAL_RECEIVED')) openOrders,
 (select count(*) from grn_receipts where status='POSTED') postedReceipts,
 (select count(*) from grn_receipts where status in ('DRAFT','SUBMITTED','APPROVED')) pendingReceipts,
 (select count(*) from stock_issues) materialIssues,
 (select count(*) from approval_requests where status='PENDING') pendingApprovals,
 (select count(distinct productId) from inventory where availableQuantity=0) stockouts,
 (select coalesce(sum(greatest(pages,1)),0) from ocr_documents where createdAt>=date_format(utc_timestamp(),'%Y-%m-01')) ocrPages,
 (select count(*) from ocr_jobs where status in ('QUEUED','RUNNING')) queuedOCR,
 (select coalesce(sum(sizeBytes),0) from ocr_documents)+(select coalesce(sum(sizeBytes),0) from receipt_attachments) storageBytes,
 utc_timestamp() measuredUTC`,[],db)
 await query('update registry set metrics=?,measured=utc_timestamp() where companyId=? and namespace=?',[JSON.stringify(counts),id,namespace],conn)
 return counts
}

