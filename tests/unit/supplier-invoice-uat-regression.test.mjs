import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const req = createRequire(import.meta.url);
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const code = ts.transpileModule(fs.readFileSync(new URL('../../lib/' + file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = {exports: {}};
  const localRequire = name => name.startsWith('./') ? load(name.slice(2) + '.ts') : req(name);
  new Function('require','module','exports',code)(localRequire, m, m.exports);
  cache.set(file, m.exports); return m.exports;
}
const {requireInvoiceTaxLocation, unresolvedInvoiceTax, invoicePaymentBlockReason} = load('supplierInvoiceControls.ts');
const {finalizeSupplierInvoiceApproval} = load('supplierInvoiceApproval.ts');
const {computeInvoiceMatch} = load('supplierInvoiceMatch.ts');

test('positive rate with unknown GST location is rejected, zero and exempt are allowed', () => {
  assert.throws(() => requireInvoiceTaxLocation(18,'TAXABLE',null), e => e.status === 400 && /GST cannot be calculated/.test(e.message));
  assert.throws(() => requireInvoiceTaxLocation(101,'TAXABLE',true), e => e.status === 400);
  assert.doesNotThrow(() => requireInvoiceTaxLocation(18,'TAXABLE',true));
  assert.doesNotThrow(() => requireInvoiceTaxLocation(18,'TAXABLE',false));
  assert.doesNotThrow(() => requireInvoiceTaxLocation(0,'TAXABLE',null));
  assert.doesNotThrow(() => requireInvoiceTaxLocation(0,'EXEMPT',null));
});
test('legacy unresolved tax is detected but valid split and exempt are not', () => {
  assert.equal(unresolvedInvoiceTax(JSON.stringify({taxStatus:'UNRESOLVED',taxCategory:'TAXABLE',ratePercent:'18',supplyType:'NONE'})),true);
  assert.equal(unresolvedInvoiceTax({ratePercent:18,taxCategory:'TAXABLE',supplyType:'INTRA'}),false);
  assert.equal(unresolvedInvoiceTax({ratePercent:0,taxCategory:'EXEMPT',supplyType:'NONE'}),false);
  assert.equal(unresolvedInvoiceTax(null),false);
  assert.equal(unresolvedInvoiceTax('bad json'),true);
});
test('payment fails closed for matching failure, missing/held/cancelled/unapproved payable or no outstanding', () => {
  const good={approvalStatus:'APPROVED',holdFlag:0,cancelledFlag:0,netPayable:'23.6000',paidAmount:'0.0000'};
  assert.equal(invoicePaymentBlockReason(true,good),null);
  assert.match(invoicePaymentBlockReason(false,good),/matching/);
  assert.match(invoicePaymentBlockReason(true,null),/missing/);
  assert.match(invoicePaymentBlockReason(true,{...good,holdFlag:1}),/hold/);
  assert.match(invoicePaymentBlockReason(true,{...good,cancelledFlag:1}),/cancelled/);
  assert.match(invoicePaymentBlockReason(true,{...good,approvalStatus:'PENDING'}),/not approved/);
  assert.match(invoicePaymentBlockReason(true,{...good,paidAmount:'23.60'}),/no outstanding/);
});
test('unresolved GST snapshot adds a server-side 3-way matching blocker', async () => {
  const db={async query(sql) {
    if (sql.includes('SELECT id, docNo, status, supplierId, supplierName, grnId, poId')) return [[{id:'i', docNo:'SI-QA', status:'DRAFT', supplierId:'s',grnId:null,poId:null}],[]];
    if (sql.includes('SELECT productId, productName, unit, quantity, rate, taxPercent, taxSnapshot')) return [[{productId:'p',productName:'QA material',quantity:'2',rate:'10',taxPercent:'18',taxSnapshot:'{"ratePercent":"18","taxCategory":"TAXABLE","taxStatus":"UNRESOLVED","supplyType":"NONE"}'}],[]];
    return [[],[]];
  }};
  const result=await computeInvoiceMatch(db,'co','i');
  assert.ok(result.blockers.some(b=>b.code==='GST_UNRESOLVED'));
  assert.equal(result.ok,false);
});
test('both final approval paths can create one payable and link it atomically', async () => {
  const invoice={id:'i',status:'SUBMITTED',docNo:'SI-QA',supplierName:'QA',subtotal:'20.0000',taxAmount:'3.6000',totalAmount:'23.6000',invoiceDate:'2026-12-26',dueDate:'2027-01-10'};
  const match={invoiceId:'i',ok:true,lines:[]};
  const calls=[]; let payable;
  const conn={async query(sql, params) {
    calls.push({sql,params});
    if(sql.includes('SELECT id FROM payables')) return [payable?[{id:payable}]:[],[]];
    if(sql.includes('INSERT INTO payables')) payable=params[0];
    return [[],[]];
  }};
  const id=await finalizeSupplierInvoiceApproval(conn,'co',invoice,{id:'checker',name:'QA Checker'},match);
  assert.equal(id,payable);
  assert.equal(calls.filter(c=>c.sql.includes('INSERT INTO payables')).length,1);
  assert.equal(calls.find(c=>c.sql.includes('INSERT INTO payables')).params.filter(v=>v==='23.6000').length,2);
  assert.match(calls.at(-1).sql,/payableId = \?/);
  assert.deepEqual(calls.at(-1).params.slice(1),[id,'i','co']);
  await finalizeSupplierInvoiceApproval(conn,'co',invoice,{id:'checker',name:'QA Checker'},match);
  assert.equal(calls.filter(c=>c.sql.includes('INSERT INTO payables')).length,1);
  await assert.rejects(()=>finalizeSupplierInvoiceApproval(conn,'co',invoice,{id:'checker',name:'QA Checker'},{...match,ok:false}),e=>e.status===409);
});
test('creation, detail, central approval and UI invoke shared guards', () => {
  const read=path=>fs.readFileSync(new URL('../../'+path,import.meta.url),'utf8');
  assert.match(read('app/api/supplier-invoices/route.ts'),/requireInvoiceTaxLocation\(ratePercent,/);
  const detail=read('app/api/supplier-invoices/[id]/route.ts');
  assert.match(detail,/invoicePaymentBlockReason\(match.ok, payable\)/);
  assert.match(detail,/finalizeSupplierInvoiceApproval\(conn,/);
  assert.doesNotMatch(detail,/paidAmount, status, holdFlag/);
  assert.match(read('app/api/approvals/[id]/route.ts'),/finalizeSupplierInvoiceApproval\(conn,/);
  assert.match(read('app/supplier-invoices/page.tsx'),/disabled=\{paymentBlocked \|\| !paymentRef.trim\(\)/);
});
