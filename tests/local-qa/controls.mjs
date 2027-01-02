// Gate entry, requisition, inspection, purchase return, adjustment, count: lifecycle, guards and ledger reconciliation.
import {login,rows,today} from './client.mjs';
import assert from 'node:assert/strict';
const make=await login(),check=await login('checker'),viewer=await login('viewer');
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
  // 7 x 100 + 18% GST comes off the approved bill; the loser of the race credits nothing.
  const won=race.find(r=>r.http===201);assert.equal(won.credit.total,'826.00');assert.equal(won.credit.refundDue,'0.00');
  assert.equal(Number(won.credit.cgst)+Number(won.credit.sgst)+Number(won.credit.igst),126);
  assert.equal(await due(),owed-826);
  const [bill]=await rows('select id from payables where "sourceId"=$1',[inv.id]);
  await make('/payables/'+bill.id+'/payments',{amount:owed,mode:'BANK'},409);
  await make('/payables/'+bill.id+'/payments',{amount:200,mode:'BANK'},201);
  // Remaining bill is 354, of which 200 is paid. Returning the last 3 leaves the supplier owing 200.
  const last=await make('/purchase-returns',ret(3),201);assert.equal(last.credit.total,'354.00');assert.equal(last.credit.refundDue,'200.00');
  const listed=(await make('/payables')).payables.find(p=>p.id===bill.id);
  assert.equal(Number(listed.netPayable),0);assert.equal(listed.outstanding,'0.00');assert.equal(listed.refundDue,'200.00');
  assert.equal((await make('/purchase-returns?pageSize=5')).rows.find(r=>r.id===last.id).credit.total,'354.00');
  await make('/purchase-returns',{...ret(1),items:[{...ret(1).items[0],grnItemId:undefined}]},400);
  // Partly invoiced receipt: unbilled units go first, then the newest invoice; mark-paid then settles the reduced bill.
  const po2=await make('/po',{supplierId:'vendor',projectId:'site',warehouseId:'store',orderDate:today,items:[{productId:'bolt',orderedQty:10,rate:100,taxPercent:18}]},201);
  await make('/po/'+po2.id,{action:'submit'});await check('/po/'+po2.id,{action:'approve'});await make('/po/'+po2.id,{action:'issue'});
  const item2=(await make('/po/'+po2.id)).items[0];
  const grn2=await make('/grn',{poId:po2.id,receiptDate:today,warehouseId:'store',items:[{productId:'bolt',receivedQty:10,acceptedQty:10,rejectedQty:0,rate:100,poItemId:item2.id}]},201);await check('/grn/'+grn2.id,{action:'post'});
  const [gi2]=(await make('/grn/'+grn2.id)).items;const bills=[];
  for(const [n,quantity] of [[1,5],[2,3]]){const b=await make('/supplier-invoices',{grnId:grn2.id,invoiceNo:'CTL'+n+'-'+grn2.docNo,invoiceDate:today,taxProfileId:'gst18',items:[{productId:'bolt',quantity,rate:100}]},201);
    await make('/supplier-invoices/'+b.id,{action:'submit'});await check('/supplier-invoices/'+b.id,{action:'approve'});bills.push(b)}
  const back=quantity=>make('/purchase-returns',{grnId:grn2.id,reason:'QA return',items:[{grnItemId:gi2.id,productId:'bolt',warehouseId:'store',quantity,rate:100}]},201);
  assert.equal((await back(2)).credit,null,'unbilled units need no credit');
  const spill=await back(4);assert.deepEqual(spill.credit.lines.map(l=>[l.invoiceId,l.quantity]),[[bills[1].id,3],[bills[0].id,1]]);
  await check('/supplier-invoices/'+bills[0].id,{action:'mark-paid',paymentRef:'CTL-PAY'});
  const [paid]=await rows('select "netPayable" n,"paidAmount" p from payables where "sourceId"=$1',[bills[0].id]);assert.deepEqual([Number(paid.n),Number(paid.p)],[472,472]);
  const gst=await make('/payables/reports?type=gst-summary');const mine=gst.rows.filter(r=>r.docType==='PURCHASE_RETURN'&&r.docNo===spill.docNo);
  assert.equal(mine.length,1);assert.equal(Number(mine[0].totalAmount),-472);
  // Adjustment
  const adj=(qtyDelta,extra={})=>({reason:'QA adjustment',items:[{productId:'bolt',warehouseId:'store',bucket:'AVAILABLE',qtyDelta}],...extra});
  const a0=await stock();
  await make('/stock-adjustments',adj(-1,{reason:''}),400);await viewer('/stock-adjustments',adj(5),403);
  await make('/stock-adjustments',adj(-(a0.avail+1)),[400,409]);assert.deepEqual(await stock(),a0,'failed adjustment rolls back');
  const submit=async(body,expected=201)=>{const d=await make('/stock-adjustments',body,expected);const row=(await make('/stock-adjustments?pageSize=5')).rows.find(r=>r.id===d.id);return {...d,approvalId:row?.approvalId,row}};
  const decide=(who,d,decision,expected=200,comment='QA')=>who('/approvals/'+d.approvalId,{decision,comment},expected);
  const up=await submit(adj(3));assert.equal(up.row.status,'SUBMITTED');assert.equal(up.row.items.length,1);
  assert.deepEqual(await stock(),a0,'stock waits for approval');
  await decide(make,up,'APPROVED',403);await decide(viewer,up,'APPROVED',403);
  const twice=await Promise.all([decide(check,up,'APPROVED',0),decide(check,up,'APPROVED',0)]);
  assert.deepEqual(twice.map(r=>r.http).sort(),[200,409],'approved once');assert.equal((await reconcile('adjust')).total,a0.total+3);
  const no=await submit(adj(4));await decide(check,no,'REJECTED');assert.equal((await reconcile('rejected')).total,a0.total+3);
  // Two requests that each fit but not together: the second approval fails and stays pending.
  const all=(await stock()).avail,first=await submit(adj(-all)),second=await submit(adj(-1));
  await decide(check,first,'APPROVED');await decide(check,second,'APPROVED',409);assert.equal((await reconcile('drained')).avail,0);
  const refill=await submit(adj(all));await decide(check,refill,'APPROVED');await decide(check,second,'APPROVED');
  const s0=await stock();const scrap=await submit({adjustmentType:'SCRAP',reason:'QA scrap',items:[{productId:'bolt',warehouseId:'store',bucket:'AVAILABLE',qtyDelta:-2},{productId:'bolt',warehouseId:'store',bucket:'DAMAGED',qtyDelta:2}]});
  await decide(check,scrap,'APPROVED');const s1=await reconcile('scrap');assert.equal(s1.avail,s0.avail-2);assert.equal(s1.total,s0.total);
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
}finally{await Promise.all([make.close(),check.close(),viewer.close()])}
