import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {createRequire} from 'node:module';
const requireNative = createRequire(import.meta.url);
const read = p => fs.readFileSync(new URL('../../'+p, import.meta.url),'utf8');
const compile = (file, req) => {
  const m = {exports:{}};
  const code = ts.transpileModule(read(file), {compilerOptions: {module: ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require','module','exports',code)(req,m,m.exports);
  return m.exports;
};
const cache = new Map();
function lib(name) {
  if(!cache.has(name)) cache.set(name,compile('lib/'+name+'.ts', k=>k.startsWith('@/lib/') ? lib(k.slice(6)) : requireNative(k)));
  return cache.get(name);
}
const version = lib('supplierInvoiceControls').supplierInvoiceDraftVersion;
function harness({status='DRAFT',foreign=false,permitted=true,maker='u',approval=false,payable=false,paymentRef=null,linked=true,otherBilled=2,duplicate=false,auditFailure=false}={}) {
  let doc={id:'i',companyId:'qa',docNo:'SI-QA',createdBy:maker,status,supplierId:'s',grnId:linked?'g':null,poId:null,paymentRef,subtotal:20,totalAmount:20};
  let items=[{id:'line1',invoiceId:'i',productId:'p',quantity:2,rate:10,amount:20}];
  const user={id:'u',companyId:'qa',name:'QA'};
  const calls=[],audits=[];
  let counter=0;
  const conn={async query(sql,args=[]) {
    calls.push({sql,args});
    if(sql.startsWith('SELECT * FROM supplier_invoices')) {
      assert.deepEqual(args,['i','qa']);
      return [foreign?[]:[structuredClone(doc)]];
    }
    if(sql.startsWith('SELECT * FROM supplier_invoice_items')) {
      assert.deepEqual(args,['i']);
      return [structuredClone(items)];
    }
    if(sql.startsWith('SELECT id FROM grn_receipts')) {
      assert.deepEqual(args,['g','qa']); assert.match(sql,/FOR UPDATE/);
      return [[{id:'g'}]];
    }
    if(sql.startsWith('SELECT id FROM approval_requests')) {
      assert.deepEqual(args,['qa','i']); return [approval?[{id:'a'}]:[]];
    }
    if(sql.startsWith('SELECT id FROM payables')) {
      assert.deepEqual(args,['qa','i']); return [payable?[{id:'z'}]:[]];
    }
    if(sql.includes('FROM suppliers')) {assert.deepEqual(args,['s','qa']);return [[{id:'s',name:'QA Supplier',state:'Delhi'}]];}
    if(sql.includes('FROM grn_receipts')) {assert.deepEqual(args,['g','qa']); assert.match(sql,/FOR UPDATE/);return [[{id:'g',supplierId:'s',supplierName:'QA Supplier'}]];}
    if(sql.includes('FROM grn_items')) return [[{productId:'p',accepted:12,returned:1}]];
    if(sql.includes('JOIN supplier_invoices')) {assert.match(sql,/si.id <> \?/);assert.deepEqual(args,['g','qa','i']);return [[{productId:'p',invoiced:otherBilled}]];}
    if(sql.includes('SELECT docNo FROM supplier_invoices')) {assert.match(sql,/id <> \?/);assert.deepEqual(args,['qa','INV-QA','i']);return [duplicate?[{docNo:'SI-other'}]:[]];}
    if(sql.includes('FROM companies')) return [[{id:'qa',state:'Delhi'}]];
    if(sql.includes('FROM products')) {assert.equal(args[1],'qa');return [[{id:args[0],name:'QA Fixture',unitType:'PCS'}]];}
    if(sql.includes('FROM payment_terms')) {assert.deepEqual(args,['t','qa']);return [[{id:'t',days:30,dueDateBasis:'INVOICE_DATE'}]];}
    if(sql.startsWith('UPDATE supplier_invoices')) {
      assert.match(sql,/WHERE id = \? AND companyId = \? AND status = 'DRAFT'/);
      assert.deepEqual(args.slice(-2),['i','qa']);
      assert.doesNotMatch(sql,/createdBy =|docNo =|SET status/);
      doc={...doc,subtotal:args[11],taxAmount:args[12],totalAmount:args[17],remarks:args[18]};
      return [{affectedRows:1}];
    }
    if(sql.startsWith('UPDATE supplier_invoice_items')) {
      assert.deepEqual(args.slice(-2),['line1','i']);
      items[0]={...items[0],quantity:args[3],rate:args[4],amount:args[6]};
      return [{affectedRows:1}];
    }
    if(sql.startsWith('INSERT INTO supplier_invoice_items')) {
      assert.equal(args[1],'i'); items.push({id:args[0],invoiceId:'i',productId:args[2],quantity:args[5]});return [{affectedRows:1}];
    }
    if(sql.startsWith('INSERT INTO audit_logs')) {
      if(auditFailure) throw Error('audit failed');
      audits.push(args);return [{affectedRows:1}];
    }
    throw Error('Unexpected SQL: '+sql);
  }};
  const dependencies={
    '@/lib/tenantHandler':{tenantHandler:fn=>fn},
    'next/server':{NextResponse:{json:(data,init={})=>({data,status:init.status??200})}},
    '@/lib/d1':{withTransaction:async fn=>{const before=structuredClone([doc,items]);try{return await fn(conn)}catch(e){[doc,items]=before;throw e;}}},
    '@/lib/rbac':{getAuthUser:async()=>user,requirePermission:(_u,p,a)=>{assert.equal(p,'po');assert.equal(a,'edit');if(!permitted)throw Object.assign(Error('Forbidden'),{status:403});},handleApiError:err=>{if(err.message==='audit failed')return {status:500};throw err;}},
    '@/services/sequenceService':{allocateDocumentNumber:()=>{throw Error('edit reallocated document number')},fiscalYearFor:()=>''},
    '@/services/stockService':{newId:p=>p+'-'+(++counter)},
    '@/lib/auditLog':{getClientIp:()=>null},
  };
  const api=compile('app/api/supplier-invoices/route.ts',name=>name in dependencies ? dependencies[name] : name.startsWith('@/lib/') ? lib(name.slice(6)) : requireNative(name));
  const originalVersion=version(doc,items);
  const payload={id:'i',draftVersion:originalVersion,supplierId:'s',grnId:linked?'g':undefined,invoiceNo:'INV-QA',invoiceDate:'2026-12-01',paymentTermsId:'t',remarks:'QA revised',items:[{id:'line1',productId:'p',quantity:3,rate:12,taxPercent:18}]};
  return {run:(change={})=>api.PUT({json:async()=>({...payload,...change})}),calls,audits,get doc(){return doc},get items(){return items}};
}
test('version is stable across order and changes with any line/header change',()=>{
  const items=[{id:'2',rate:4},{id:'1',rate:3}], hdr={b:2,a:1};
  assert.equal(version(hdr,items),version({a:1,b:2},[...items].reverse()));
  assert.notEqual(version(hdr,items),version(hdr,[{id:'2',rate:5},items[1]]));
  assert.notEqual(version(hdr,items),version({...hdr,a:2},items));
});
test('draft edit recalculates GST/payment terms, preserves identity, keeps existing line IDs, appends a new line and audits',async()=>{
  const h=harness();
  const r=await h.run({items:[{id:'line1',productId:'p',quantity:3,rate:12,taxPercent:18},{productId:'p',quantity:1,rate:12,taxPercent:18}]});
  assert.equal(r.status,200);
  assert.equal(r.data.docNo,'SI-QA');
  assert.equal(r.data.subtotal,48);assert.equal(r.data.taxAmount,8.64);assert.equal(r.data.totalAmount,56.64);
  assert.equal(r.data.dueDate,'2026-12-31');
  assert.equal(h.doc.createdBy,'u');assert.equal(h.doc.status,'DRAFT');
  assert.equal(h.items[0].id,'line1');assert.equal(h.items[0].quantity,3);assert.equal(h.items.length,2);
  assert.equal(h.audits.length,1);
  const change=JSON.parse(h.audits[0][7]);assert.equal(change.before.items[0].quantity,2);assert.equal(change.after.items[0].quantity,3);
  assert.equal(h.audits[0][8],'qa');
  assert.ok(h.calls.filter(c=>/^(UPDATE|INSERT|DELETE)/.test(c.sql)).every(c=>/^UPDATE supplier_invoice|^INSERT INTO supplier_invoice_items|^INSERT INTO audit_logs/.test(c.sql)));
  assert.equal((await h.run()).status,409);
});
test('non-draft, foreign tenant, missing permission, different maker, downstream history reject before writes',async()=>{
  for(const [options,status] of [
    [{status:'SUBMITTED'},409],[{status:'APPROVED'},409],[{status:'CANCELLED'},409],
    [{foreign:true},404],[{permitted:false},403],[{maker:'another'},403],
    [{approval:true},409],[{payable:true},409],[{paymentRef:'already-paid'},409],
  ]) {
    const h=harness(options);
    assert.equal((await h.run()).status,status);
    assert.ok(!h.calls.some(c=>/^(UPDATE|INSERT|DELETE)/.test(c.sql)));
  }
});
test('stale token, changing saved GRN, duplicate invoice, overbilling or omitted/external line IDs cannot mutate',async()=>{
  const cases=[
    [{},{draftVersion:'0'.repeat(64)},409],
    [{},{grnId:'different'},409],
    [{duplicate:true},{},409],
    [{},{items:[{id:'line1',productId:'p',quantity:10,rate:12}]},409],
    [{},{items:[{productId:'p',quantity:1,rate:10}]},409],
    [{},{items:[{id:'other-line',productId:'p',quantity:1,rate:10}]},400],
    [{},{invoiceDate:'2026-02-31'},400],
    [{},{projectId:'!bad'},400],
    [{},{items:[{id:'line1',productId:'p',quantity:1,rate:10},{id:'line1',productId:'p',quantity:1,rate:10}]},400],
  ];
  for(const [opts,change,status] of cases){
    const h=harness(opts);assert.equal((await h.run(change)).status,status);
    assert.ok(!h.calls.some(c=>/^(UPDATE|INSERT|DELETE)/.test(c.sql)));
  }
});
test('audit write failure rolls back header and lines',async()=>{
  const h=harness({auditFailure:true});
  assert.equal((await h.run()).status,500);
  assert.equal(h.doc.subtotal,20);assert.equal(h.items[0].quantity,2);assert.equal(h.audits.length,0);
});
test('detail supplies edit token and visible editor retains existing lines and GRN/attachments',()=>{
  assert.match(read('app/api/supplier-invoices/[id]/route.ts'),/draftVersion: header.status === 'DRAFT' \? supplierInvoiceDraftVersion\(header, items\) : null/);
  const page=read('app/supplier-invoices/page.tsx');
  assert.match(page,/detail.createdBy === user\?\.id && detail.draftVersion/);
  assert.match(page,/method: editing \? 'PUT' : 'POST'/);
  assert.match(page,/disabled=\{Boolean\(editing && l.id\)\}/);
  assert.match(page,/label="Linked GRN" disabled=\{Boolean\(editing\)\}/);
  assert.match(page,/!editing && invoiceFile && form.grnId/);
  const grn=read('app/api/supplier-invoices/grn-lines/route.ts');
  assert.match(grn,/WHERE id = \? AND companyId = \? AND grnId = \? AND status = 'DRAFT' AND createdBy = \?/);
  assert.match(grn,/si.id <> \?/);
});
