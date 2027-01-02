// Gate entry, requisition, inspection, purchase return, adjustment, count: lifecycle, guards and ledger reconciliation.
import {login,rows,today} from './client.mjs';
import assert from 'node:assert/strict';
const make=await login(),check=await login('checker'),viewer=await login('viewer');
const findings=[];const soft=(ok,msg)=>{if(!ok)findings.push(msg)};
const stock=async()=>{const [r]=await rows(`select (select coalesce(sum("availableQuantity"),0) from inventory where "productId"='bolt' and "warehouseId"='store') avail,(select coalesce(sum("totalQuantity"),0) from inventory where "productId"='bolt' and "warehouseId"='store') total,(select coalesce(sum("qtyDelta"),0) from stock_ledger where "productId"='bolt' and "warehouseId"='store') ledger`);return {avail:Number(r.avail),total:Number(r.total),ledger:Number(r.ledger)}};
const reconcile=async label=>{const s=await stock();assert.equal(s.total,s.ledger,label+' ledger');return s};
try{
  // Material requisition
  const mr=await make('/mreq',{projectId:'site',sourceWarehouseId:'store',items:[{productId:'bolt',requestedQty:5}]},201);
  await make('/mreq/'+mr.id,{action:'submit'});await make('/mreq/'+mr.id,{action:'approve'},403);
  await viewer('/mreq/'+mr.id,{action:'approve'},403);
  await check('/mreq/'+mr.id,{action:'approve'});await check('/mreq/'+mr.id,{action:'approve'},409);
  await make('/mreq/'+mr.id,{action:'cancel'},409);
  await make('/mreq',{items:[{productId:'bolt',requestedQty:-1}]},400);
  // Direct PO, gate entry, GRN
  const po=await make('/po',{supplierId:'vendor',projectId:'site',warehouseId:'store',orderDate:today,items:[{productId:'bolt',orderedQty:20,rate:100,taxPercent:18}]},201);
  await make('/po/'+po.id,{action:'submit'});await check('/po/'+po.id,{action:'approve'});await make('/po/'+po.id,{action:'issue'});
  const gate=await make('/gate-entries',{poId:po.id,entryDate:today,vehicleNo:'MH12QA0001'},201);
  await make('/gate-entries/'+gate.id,{action:'exit'});await make('/gate-entries/'+gate.id,{action:'exit'},409);
  const item=(await make('/po/'+po.id)).items[0];
  const before=await reconcile('start');
  const line=(receivedQty,acceptedQty,rejectedQty=0)=>({poId:po.id,receiptDate:today,warehouseId:'store',items:[{productId:'bolt',receivedQty,acceptedQty,rejectedQty,rate:100,poItemId:item.id}]});
  await make('/grn',line(21,21),[400,409]);
  const grn=await make('/grn',line(12,10,2),201);await check('/grn/'+grn.id,{action:'post'});
  const received=await reconcile('partial receipt');assert.equal(received.avail,before.avail+10,'only accepted quantity is available');
  const [gi]=(await make('/grn/'+grn.id)).items;
  await make('/quality-inspections',{grnId:grn.id,items:[{grnItemId:gi.id,acceptedQty:99,rejectedQty:0}]},400);
  await make('/quality-inspections',{grnId:grn.id,items:[{grnItemId:gi.id,acceptedQty:10,rejectedQty:2}]},201);
  // Invoice then return: does the supplier balance move?
  const inv=await make('/supplier-invoices',{grnId:grn.id,invoiceNo:'CTL-'+grn.docNo,invoiceDate:today,taxProfileId:'gst18',items:[{productId:'bolt',quantity:10,rate:100}]},201);
  await make('/supplier-invoices/'+inv.id,{action:'submit'});await check('/supplier-invoices/'+inv.id,{action:'approve'});
  const due=async()=>Number((await rows('select "netPayable" n from payables where "sourceId"=$1',[inv.id]))[0].n);
  const owed=await due(),pre=await reconcile('before return');
  const ret=q=>({grnId:grn.id,reason:'QA return',items:[{grnItemId:gi.id,productId:'bolt',warehouseId:'store',quantity:q,rate:100}]});
  await make('/purchase-returns',ret(13),409);
  const race=await Promise.all([make('/purchase-returns',ret(7),0),make('/purchase-returns',ret(7),0)]);
  assert.deepEqual(race.map(r=>r.http).sort(),[201,409],'concurrent over-return blocked');
  assert.equal((await reconcile('return')).total,pre.total-7);
  soft(await due()<owed,`purchase return of 7 units left supplier payable unchanged at ${owed}`);
  // Adjustment
  const adj=(qtyDelta,extra={})=>({reason:'QA adjustment',items:[{productId:'bolt',warehouseId:'store',bucket:'AVAILABLE',qtyDelta}],...extra});
  const a0=await stock();
  await make('/stock-adjustments',adj(-1,{reason:''}),400);await viewer('/stock-adjustments',adj(5),403);
  await make('/stock-adjustments',adj(-(a0.avail+1)),[400,409]);assert.deepEqual(await stock(),a0,'failed adjustment rolls back');
  await make('/stock-adjustments',adj(3),201);assert.equal((await reconcile('adjust')).total,a0.total+3);
  soft(false,'stock adjustment is posted by its maker with no approval step');
  // Count
  const count=await make('/stock-counts',{warehouseId:'store',countType:'CYCLE'},201);
  const doc=await make('/stock-counts/'+count.id);const target=doc.items.find(i=>i.productId==='bolt');
  await make('/stock-counts/'+count.id,{action:'submit'},409);
  const c0=await stock();
  await make('/stock-counts/'+count.id,{items:doc.items.map(i=>({id:i.id,countedQty:i===target?Number(i.systemQty)-2:Number(i.systemQty)}))},200,'PATCH');
  await make('/stock-counts/'+count.id,{action:'submit'});await make('/stock-counts/'+count.id,{action:'post'},409);
  await make('/stock-counts/'+count.id,{action:'approve'},403);await check('/stock-counts/'+count.id,{action:'approve'});
  await make('/stock-counts/'+count.id,{action:'post'});await make('/stock-counts/'+count.id,{action:'post'},409);
  assert.equal((await reconcile('count')).total,c0.total-2);
  console.log('controls ok');
}finally{console.log('POLICY FINDINGS',findings);await Promise.all([make.close(),check.close(),viewer.close()])}
