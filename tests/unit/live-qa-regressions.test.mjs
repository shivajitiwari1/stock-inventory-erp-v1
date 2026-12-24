import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const read = p => fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
function loadTS(path, deps = {}) {
 const src = ts.transpileModule(read(path), {compilerOptions:{module: ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const mod = {exports:{}};
 new Function('require','module','exports',src)(key=>key in deps ? deps[key] : require(key),mod,mod.exports);
 return mod.exports;
}
const {isDmrMaker} = loadTS('lib/dmrApproval.ts');
const {rewrite} = loadTS('lib/sql/rewrite.ts',{'./catalog.json':JSON.parse(read('lib/sql/catalog.json'))});
const schema='erp_tenant_test';
test('maker-checker blocks creator, editor and submitter; permits separate checker',()=>{
 const entry={createdBy:'creator',updatedBy:'editor',submittedBy:'submitter'};
 for(const id of ['creator','editor','submitter']) assert.equal(isDmrMaker(entry,id),true);
 assert.equal(isDmrMaker(entry,'checker'),false);
 assert.match(read('app/api/dmr/entries/[id]/route.ts'),/action === 'approve' \|\| action === 'reject'\) && isDmrMaker\(entry, user\.id\)/);
});
test('contractor bills query preserves proper qualified column identifiers',()=>{
 const sql=read('app/api/contractor-bills/route.ts').match(/\x60(SELECT b\.\*,[\s\S]+?)\x60/)[1];
 const actual=rewrite(sql,['company'],schema).text;
 assert.match(actual, /"w"\."woNo"/);
 assert.match(actual, /"b"\."woId"/);
 assert.match(actual, /"b"\."companyId"/);
 assert.doesNotMatch(actual,/\.\s*'[^']+'/);
});
test('quotation items use scoped parent; lock serializes quantity allocation',()=>{
 const src=read('app/api/po/route.ts');
 assert.match(src,/supplier_quotations WHERE id = \? AND companyId = \? FOR UPDATE/);
 assert.equal((src.match(/FROM quotation_items qi JOIN supplier_quotations q ON q\.id = qi\.quotationId WHERE q\.id = \? AND q\.companyId = \?/g)||[]).length,2);
});
test('PO list returns company-scoped project and warehouse; date fields have captions',()=>{
 const src=read('app/api/po/route.ts');
 assert.match(src,/pr.companyId = p.companyId/);
 assert.match(src,/w.companyId = p.companyId/);
 const ui=read('app/po/page.tsx');
 for(const label of ['Project Name','Warehouse Name','Order Date','Expected Delivery Date']) assert.ok(ui.includes(label));
});
test('platform audit writer matches platform reader and stores outcome',()=>{
 assert.match(read('lib/controlDb.ts'),/insert into events\(requestId,actor,action,companyId,reason,details,outcome\)/);
 assert.match(read('lib/platformRead.ts'),/from events/);
});
test('shared stock allocation SQL uses identifiers not quoted string tokens',()=>{
 const src=read('lib/stockAllocation.ts');
 const sql=src.match(/\x60(INSERT INTO stock_allocations[\s\S]+?)\x60/)[1];
 const actual=rewrite(sql,['id','co','project','product','warehouse',1,'2026-12-24','2026-12-24'],schema).text;
 assert.match(actual,/"updatedAt" = EXCLUDED\."updatedAt"/i);
 assert.doesNotMatch(actual,/'updatedAt'/);
});
