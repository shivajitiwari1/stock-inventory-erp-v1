import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import crypto from 'node:crypto';

const read = p => fs.readFileSync(new URL('../../'+p, import.meta.url), 'utf8');
function harness({status='DRAFT', permitted=true, foreign=false, approval=false, payable=false, payableId=null, paymentRef=null, auditFailure=false}={}) {
  const doc={id:'i', companyId:'qa', docNo:'SI-QA', status, grnId:'g', payableId, paymentRef};
  const calls=[], audits=[];
  const user={id:'u',name:'QA',companyId:'qa'};
  const conn={async query(sql,args) {
    calls.push({sql,args});
    if(sql.startsWith('SELECT * FROM supplier_invoices')) {
      assert.deepEqual(args,['i','qa']); assert.match(sql,/FOR UPDATE/); return [foreign?[]:[{...doc}]];
    }
    if(sql.startsWith('SELECT id FROM grn_receipts')) {assert.deepEqual(args,['g','qa']); assert.match(sql,/FOR UPDATE/); return [[{id:'g'}]];}
    if(sql.startsWith('SELECT id FROM approval_requests')) {assert.deepEqual(args,['qa','i']); return [approval?[{id:'a'}]:[]];}
    if(sql.startsWith('SELECT id FROM payables')) {assert.deepEqual(args,['qa','i']); return [payable?[{id:'p'}]:[]];}
    if(sql.startsWith('UPDATE supplier_invoices')) {assert.match(sql,/status = 'DRAFT'/); assert.deepEqual(args,['i','qa']); doc.status='CANCELLED'; return [{affectedRows:1}];}
    if(sql.startsWith('INSERT INTO audit_logs')) {if(auditFailure) throw Error('audit failure'); audits.push(args); return [{affectedRows:1}];}
    throw Error('Unexpected query: '+sql);
  }};
  const deps={
    '@/lib/tenantHandler':{tenantHandler:fn=>fn},
    'next/server':{NextResponse:{json:(data,init={})=>({data,status:init.status??200})}},
    crypto:{default:crypto},
    '@/lib/sql-types':{},
    '@/lib/d1':{withTransaction:async fn=>{const before=doc.status;try{return await fn(conn)}catch(e){doc.status=before;throw e;}}},
    '@/lib/rbac':{getAuthUser:async()=>user,requirePermission:(_u,p,a)=>{assert.equal(p,'po');assert.equal(a,'edit');if(!permitted)throw Object.assign(Error('Forbidden'),{status:403});},handleApiError:()=>({status:500})},
    '@/lib/validation':{asString:(v,n)=>typeof v==='string'?v.trim().slice(0,n)||null:null},
    '@/lib/auditLog':{getClientIp:()=>null},
    '@/lib/supplierInvoiceMatch':{}, '@/lib/supplierInvoiceControls':{}, '@/lib/supplierInvoiceApproval':{}, '@/services/approvalService':{},
  };
  const m={exports:{}};
  const code=ts.transpileModule(read('app/api/supplier-invoices/[id]/route.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('require','module','exports',code)(k=>{if(!(k in deps))throw Error(k);return deps[k]},m,m.exports);
  const run=(comment='QA duplicate draft')=>m.exports.POST({json:async()=>({action:'cancel',comment}),headers:new Headers()},{params:Promise.resolve({id:'i'})});
  return {run,doc,calls,audits};
}

test('draft cancellation preserves identity, locks GRN, writes one audit record, no financial/stock mutation',async()=>{
  const h=harness();const r=await h.run();
  assert.equal(r.status,200);assert.equal(r.data.status,'CANCELLED');
  assert.equal(h.doc.status,'CANCELLED');assert.equal(h.doc.docNo,'SI-QA');
  assert.equal(h.audits.length,1);assert.equal(JSON.parse(h.audits[0][6]).reason,'QA duplicate draft');
  assert.equal(h.audits[0][8],'qa');
  assert.equal(h.calls.filter(c=>/^(UPDATE|INSERT|DELETE)/.test(c.sql)).length,2);
  assert.equal((await h.run()).status,409);assert.equal(h.audits.length,1);
});
test('missing reason is rejected with no mutation',async()=>{const h=harness();assert.equal((await h.run('  ')).status,400);assert.equal(h.doc.status,'DRAFT');assert.equal(h.audits.length,0);});
test('non-drafts, foreign tenant, or missing edit permission cannot cancel',async()=>{
  for(const status of ['SUBMITTED','APPROVED','REJECTED','PAID','CANCELLED']){const h=harness({status});assert.equal((await h.run()).status,409);assert.equal(h.doc.status,status);}
  const foreign=harness({foreign:true});assert.equal((await foreign.run()).status,404);assert.equal(foreign.audits.length,0);
  const denied=harness({permitted:false});assert.equal((await denied.run()).status,403);assert.equal(denied.doc.status,'DRAFT');
});
test('approval and payable history prevent draft cancellation',async()=>{
  for(const opts of [{approval:true},{payable:true},{payableId:'p'},{paymentRef:'r'}]){const h=harness(opts);assert.equal((await h.run()).status,409);assert.equal(h.doc.status,'DRAFT');assert.equal(h.audits.length,0);}
});
test('audit failure rolls back cancellation',async()=>{const h=harness({auditFailure:true});assert.equal((await h.run()).status,500);assert.equal(h.doc.status,'DRAFT');});
test('cancelled invoices release billable quantity but keep duplicate-number protection and report exclusions',()=>{
  for(const p of ['app/api/supplier-invoices/route.ts','app/api/supplier-invoices/grn-lines/route.ts','lib/supplierInvoiceMatch.ts'])assert.match(read(p),/si\.status NOT IN \('REJECTED', 'CANCELLED'\)/);
  assert.match(read('app/api/supplier-invoices/route.ts'),/invoiceNo = \? AND status <> 'REJECTED'/);
  for(const p of ['app/api/projects/dashboard/route.ts','app/api/analytics/[kind]/route.ts','app/api/dmr/reconciliation/route.ts'])assert.match(read(p),/status (?:NOT IN \('REJECTED', 'CANCELLED'\)|<> 'CANCELLED')/);
});
test('draft-only accessible confirmation, visible error, cancelled filter and retained reason',()=>{
  const s=read('app/supplier-invoices/page.tsx');
  assert.match(s,/detail.status === 'DRAFT' && canDo\('po', 'edit'\)[\s\S]*?Cancel draft/);
  assert.match(s,/htmlFor="invoice-cancellation-reason"/);
  assert.match(s,/disabled=\{cancelReason.trim\(\).length < 3 \|\| acting !== null\}/);
  assert.match(s,/cancelError && <p role="alert"/);
  assert.match(s,/'REJECTED', 'CANCELLED'\]\.map/);
  assert.match(s,/detail.cancellationReason/);
});
test('cancelled invoice documents retained through both attachment mutation paths',()=>{
  const docs=read('app/api/documents/route.ts');
  assert.match(docs,/writing && entityType === 'supplier_invoice' && row.status === 'CANCELLED'/);
  assert.match(docs,/await assertEntity\(user.companyId, entityType, entityId, true\)/);
  assert.match(docs,/if \(row.entityType === 'supplier_invoice'\) await assertEntity\(user.companyId, 'supplier_invoice', String\(row.entityId\), true\)/);
  const grn=read('app/api/grn/[id]/attachments/route.ts');
  assert.equal((grn.match(/Cancelled invoice documents are read-only/g)||[]).length,2);
  assert.match(read('app/supplier-invoices/page.tsx'),/detail.status !== 'CANCELLED' && canDo\('grn', 'delete'\)/);
});
