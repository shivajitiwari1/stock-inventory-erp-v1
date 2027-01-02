// A dedicated approver: can approve what others raise, can raise nothing, and can change nothing else.
import {login,rows,today} from './client.mjs';
import {password} from './local.mjs';
import assert from 'node:assert/strict';
const view={view:true},approve={view:true,approve:true};
export const approverPermissions={dashboard:view,approvals:approve,mreq:approve,pr:approve,rfq:approve,po:approve,grn:approve,'stock-management':approve,
 inventory:view,products:view,suppliers:view,warehouses:view,contractors:view,'gate-entry':view,'supply-receipts':view,'stock-issues':view,'stock-transfers':view,dmr:view,reports:view,notifications:view};
const docs=['MREQ','PR','PO','RFQ','SI','QI','COUNT','ADJ'];
const make=await login(),check=await login('checker');let boss;
try{
 const who='approver'+Date.now();
 await make('/users',{name:'QA Approver',email:who+'@qaone.invalid',password,role:'APPROVER',permissions:approverPermissions},201);
 for(const docType of docs)await make('/admin/approval-policies',{docType,steps:[{requiredRole:'APPROVER'}]});
 boss=await login(who);
 await boss('/approvals',undefined,428);// must replace the first password before doing anything
 const next=password+'x1';await boss('/auth/change-password',{currentPassword:password,newPassword:next});await boss.close();
 boss=await login(who,'qaone',next);
 const pr=await make('/pr',{projectId:'site',sourceWarehouseId:'store',items:[{productId:'bolt',requestedQty:2,estimatedRate:100}]},201);
 await make('/pr/'+pr.id,{action:'submit'});await make('/pr/'+pr.id,{action:'approve'},403);await boss('/pr/'+pr.id,{action:'approve'});
 const po=await make('/po',{supplierId:'vendor',projectId:'site',warehouseId:'store',orderDate:today,items:[{productId:'bolt',orderedQty:3,rate:100,taxPercent:18}]},201);
 await make('/po/'+po.id,{action:'submit'});await boss('/po/'+po.id,{action:'approve'});await make('/po/'+po.id,{action:'issue'});
 const item=(await make('/po/'+po.id)).items[0];
 const grn=await make('/grn',{poId:po.id,receiptDate:today,warehouseId:'store',items:[{productId:'bolt',receivedQty:3,acceptedQty:3,rejectedQty:0,rate:100,poItemId:item.id}]},201);
 await check('/grn/'+grn.id,{action:'post'});
 const inv=await make('/supplier-invoices',{grnId:grn.id,invoiceNo:'APR-'+grn.docNo,invoiceDate:today,taxProfileId:'gst18',items:[{productId:'bolt',quantity:3,rate:100}]},201);
 await make('/supplier-invoices/'+inv.id,{action:'submit'});await boss('/supplier-invoices/'+inv.id,{action:'approve'});
 const [{n}]=await rows(`select count(*)::int n from payables where "sourceId"=$1`,[inv.id]);assert.equal(n,1,'approved invoice is payable');
 const adj=await make('/stock-adjustments',{reason:'QA approver',items:[{productId:'bolt',warehouseId:'store',bucket:'AVAILABLE',qtyDelta:1}]},201);
 await boss('/approvals/'+adj.approvalId,{decision:'APPROVED',comment:'QA'});
 await boss('/po',{supplierId:'vendor',projectId:'site',warehouseId:'store',orderDate:today,items:[{productId:'bolt',orderedQty:1,rate:1}]},403);
 await boss('/stock-adjustments',{reason:'x',items:[{productId:'bolt',warehouseId:'store',bucket:'AVAILABLE',qtyDelta:1}]},403);
 await boss('/users',{name:'x',email:'x@qaone.invalid',password},403);
 await boss('/admin/approval-policies',{docType:'PO',steps:[{requiredRole:'APPROVER'}]},403);
 console.log('approver ok');
}finally{
 const {db}=await import('./local.mjs');const c=await db();
 try{await c.query(`delete from erp_tenant_qaone.approval_policies`)}finally{await c.end()}
 await Promise.all([make.close(),check.close(),boss?.close()]);
}
