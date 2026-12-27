import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
const req=createRequire(import.meta.url);
const root=new URL('../../',import.meta.url);
function load(file, mocks={},cache=new Map()){
 if(cache.has(file))return cache.get(file).exports;
 const loaded={exports:{}};cache.set(file,loaded);
 const code=ts.transpileModule(fs.readFileSync(new URL(file,root),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const localRequire=key=>{
  if(Object.hasOwn(mocks,key))return mocks[key];
  if(key.startsWith('@/'))return load(key.slice(2)+'.ts',mocks,cache);
  if(key.startsWith('.'))return load(path.posix.normalize(path.posix.join(path.posix.dirname(file),key))+'.ts',mocks,cache);
  return req(key);
 };
 new Function('require','module','exports',code)(localRequire,loaded,loaded.exports);
 return loaded.exports;
}
const mainBill={id:'pay1',sourceType:'SUPPLIER_INVOICE',sourceId:'si1',netPayable:'118.00',paidAmount:'0.00',holdFlag:0,cancelledFlag:0,approvalStatus:'APPROVED'};
const mainInvoice={id:'si1',docNo:'SI-QA',status:'APPROVED',supplierId:'sup1',supplierName:'QA Supplier',grnId:'grn1',poId:'po1',payableId:'pay1',createdBy:'maker'};
function scenario({bill={},invoice={},noInvoice=false,unmatched=false,priorPayment='0.00',permission=true}={}){
 const b={...mainBill,paidAmount:priorPayment,...bill};const i={...mainInvoice,...invoice};
 const calls=[];
 const conn={async query(sql,params=[]){
  calls.push({sql,params});
  if(sql.includes('FROM payables WHERE'))return [[b],[]];
  if(sql.includes('FROM supplier_invoices WHERE') && sql.includes('SELECT *'))return [noInvoice?[]:[i],[]];
  if(sql.includes('SELECT id, docNo, status, supplierId, supplierName, grnId, poId'))return [noInvoice?[]:[i],[]];
  if(sql.includes('FROM supplier_invoice_items WHERE invoiceId'))return [[{productId:'p1',productName:'QA product',unit:'PCS',quantity:'10',rate:'10',taxPercent:'18',taxSnapshot:JSON.stringify({ratePercent:18,supplyType:'INTRA',taxCategory:'TAXABLE'})}],[]];
  if(sql.includes('FROM grn_receipts WHERE'))return [unmatched?[]:[{id:'grn1',docNo:'GRN-QA',status:'POSTED',supplierId:'sup1',poId:'po1'}],[]];
  if(sql.includes('FROM purchase_orders WHERE'))return [[{id:'po1',docNo:'PO-QA',status:'ISSUED',supplierId:'sup1'}],[]];
  if(sql.includes('FROM grn_items WHERE'))return [[{productId:'p1',received:'10',accepted:'10',returned:'0',unit:'PCS'}],[]];
  if(sql.includes('FROM purchase_order_items WHERE'))return [[{productId:'p1',rate:'10',taxPercent:'18',orderedQty:'10'}],[]];
  if(sql.includes('SELECT id, docNo FROM supplier_invoices')||sql.includes('FROM approval_requests')||sql.includes('FROM supplier_invoice_items sii'))return [[],[]];
  if(sql.match(/^\s*(INSERT|UPDATE)\b/i))return [[],[]];
  throw new Error('Unhandled fake SQL: '+sql);
 }};
 const mocks={
  'next/server':{NextResponse:{json:(data,init)=>Response.json(data,init)}},
  '@/lib/tenantHandler':{tenantHandler:fn=>fn},
  '@/lib/d1':{withTransaction:fn=>fn(conn),d1Query:async(sql,params)=>(await conn.query(sql,params))[0],d1Run:async(sql,params)=>conn.query(sql,params),getPool:()=>conn},
  '@/lib/rbac':{getAuthUser:async()=>({id:'checker',name:'QA Checker',companyId:'co',role:'ADMIN'}),requirePermission:()=>{if(!permission)throw Object.assign(new Error('forbidden'),{status:403})},handleApiError:e=>Response.json({error:e.message},{status:e.status??500})},
  '@/lib/auditLog':{getAuditUser:async()=>({userId:'checker',userName:'QA Checker'}),getClientIp:()=>'',writeAuditLog:async()=>{}},
  '@/lib/validation':{asString:(x,n)=>typeof x==='string'?x.slice(0,n):null},
  '@/services/approvalService':{},
  '@/lib/paymentTerms':{dueDateFor:()=>null,paymentTermSnapshot:()=>({})},
 };
 const context=id=>({params:Promise.resolve({id})});
 const post=async(file,id,body)=>{
  const route=load(file,mocks);
  return route.POST(new Request('https://qa.invalid/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),context(id));
 };
 const payment=(amount='118.00')=>post('app/api/payables/[id]/payments/route.ts',b.id,{amount,mode:'BANK',reference:'QA-only',paidOn:'2026-12-27'});
 const markPaid=()=>post('app/api/supplier-invoices/[id]/route.ts',i.id,{action:'mark-paid',paymentRef:'QA-only'});
 const mutations=()=>calls.filter(c=>/^\s*(INSERT|UPDATE)\b/i.test(c.sql));
 return {payment,markPaid,calls,mutations,b,i};
}
test('on-hold manual payable cannot be paid',async()=>{
 const x=scenario({bill:{sourceType:'MANUAL',sourceId:null,holdFlag:1}});
 const r=await x.payment();assert.equal(r.status,409);assert.equal(x.mutations().length,0);
});
test('approved manual payable can receive a valid partial payment without touching an invoice',async()=>{
 const x=scenario({bill:{sourceType:'MANUAL',sourceId:null}});
 const res=await x.payment('10.00');assert.equal(res.status,201);assert.equal((await res.json()).outstanding,'108.00');
 assert.equal(x.mutations().filter(c=>c.sql.includes('UPDATE supplier_invoices')).length,0);
});
test('on-hold linked invoice payable cannot be paid',async()=>{
 const x=scenario({bill:{holdFlag:1}});assert.equal((await x.payment()).status,409);assert.equal(x.mutations().length,0);
});
test('unapproved source invoice cannot be paid through payable endpoint',async()=>{
 const x=scenario({invoice:{status:'DRAFT'}});assert.equal((await x.payment()).status,409);assert.equal(x.mutations().length,0);
});
test('missing source invoice cannot be paid',async()=>{
 const x=scenario({noInvoice:true});assert.equal((await x.payment()).status,409);assert.equal(x.mutations().length,0);
});
test('unmatched source invoice cannot be paid via partial or full payment',async()=>{
 for(const amount of ['1.00','118.00']){const x=scenario({unmatched:true});assert.equal((await x.payment(amount)).status,409);assert.equal(x.mutations().length,0);}
});
test('noncanonical payable link cannot be paid',async()=>{
 const x=scenario({invoice:{payableId:'pay-other'}});assert.equal((await x.payment()).status,409);assert.equal(x.mutations().length,0);
});
test('linked payable partial payment leaves invoice approved; final payment updates source',async()=>{
 const partial=scenario();const p=await partial.payment('18.00');assert.equal(p.status,201);assert.equal((await p.json()).outstanding,'100.00');assert.equal(partial.mutations().filter(c=>c.sql.includes('UPDATE supplier_invoices')).length,0);
 const final=scenario({priorPayment:'18.00'});const f=await final.payment('100.00');assert.equal(f.status,201);assert.equal((await f.json()).outstanding,'0.00');assert.equal(final.mutations().filter(c=>c.sql.includes('UPDATE supplier_invoices')).length,1);
 const locks=final.calls.filter(c=>c.sql.includes('FOR UPDATE')).map(c=>c.sql);
 assert.match(locks[0],/supplier_invoices/);assert.match(locks[1],/grn_receipts/);assert.match(locks[2],/payables/);
});
test('overpayment and unapproved payable block before ledger writes',async()=>{
 const over=scenario();assert.equal((await over.payment('118.01')).status,409);assert.equal(over.mutations().length,0);
 const pending=scenario({bill:{approvalStatus:'PENDING'}});assert.equal((await pending.payment()).status,409);assert.equal(pending.mutations().length,0);
});
test('invoice mark-paid refuses noncanonical payable link',async()=>{
 const x=scenario({invoice:{payableId:'pay-other'}});assert.equal((await x.markPaid()).status,409);assert.equal(x.mutations().length,0);
});
test('invoice mark-paid rejects fractional-paise balance rather than rounding ledger mismatch',async()=>{
 const x=scenario({bill:{netPayable:'118.0040'}});assert.equal((await x.markPaid()).status,409);assert.equal(x.mutations().length,0);
});
test('invoice mark-paid records exact remaining paise from previous partial payment',async()=>{
 const x=scenario({priorPayment:'18.01'});assert.equal((await x.markPaid()).status,200);
 const payment=x.mutations().find(c=>c.sql.includes('INSERT INTO payable_payments'));
 assert.equal(String(payment.params[3]),'99.99');assert.equal(x.mutations().filter(c=>c.sql.includes('UPDATE supplier_invoices')).length,1);
});
test('manual create API rejects caller-supplied system-owned source link',async()=>{
 const mutations=[];
 const mocks={
  'next/server':{NextResponse:{json:(body,init)=>Response.json(body,init)}},
  '@/lib/tenantHandler':{tenantHandler:fn=>fn},
  '@/lib/d1':{d1Run:async(sql,args)=>mutations.push({sql,args}),d1Query:async()=>[{...mainBill}]},
  '@/lib/rbac':{getAuthUser:async()=>({id:'qa',companyId:'co'}),handleApiError:e=>Response.json({error:e.message},{status:500})},
  '@/lib/auditLog':{getAuditUser:async()=>({}),writeAuditLog:async()=>{},getClientIp:()=>''},
  '@/lib/paymentTerms':{},
 };
 const route=load('app/api/payables/route.ts',mocks);
 const body={partyName:'Synthetic',billDate:'2026-12-27',billAmount:'10.00',sourceType:'SUPPLIER_INVOICE',sourceId:'si1'};
 const r=await route.POST(new Request('https://qa.invalid/api',{method:'POST',body:JSON.stringify(body)}));
 assert.equal(r.status,400);assert.equal(mutations.length,0);
 const manual={partyName:body.partyName,billDate:body.billDate,billAmount:body.billAmount};
 const valid=await route.POST(new Request('https://qa.invalid/api',{method:'POST',body:JSON.stringify(manual)}));
 assert.equal(valid.status,201);assert.equal(mutations.length,1);assert.equal(mutations[0].args[2],'MANUAL');assert.equal(mutations[0].args[3],null);
});
