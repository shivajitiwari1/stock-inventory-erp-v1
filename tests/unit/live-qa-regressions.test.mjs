import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const read = p => fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
function loadTS(path, deps = {}, cache = new Map()) {
 const resolved = path.replace(/\\/g,'/').replace(/\.ts$/,'').replace(/^\.\//,'') + '.ts';
 if (cache.has(resolved)) return cache.get(resolved);
 const mod = {exports:{}};
 cache.set(resolved, mod.exports);
 const src = ts.transpileModule(read(resolved), {compilerOptions:{module: ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const dir = resolved.slice(0, resolved.lastIndexOf('/') + 1);
 const localRequire = key => {
  if (key in deps) return deps[key];
  if (key.startsWith('./') || key.startsWith('../')) {
    const base = key.replace(/^\.\//,'');
    const depPath = key.startsWith('./') ? dir + base.replace(/\.ts$/,'') + '.ts' : dir + base;
    if (fs.existsSync(new URL('../../'+depPath, import.meta.url))) return loadTS(depPath, deps, cache);
  }
  return require(key);
 };
 new Function('require','module','exports',src)(localRequire,mod,mod.exports);
 cache.set(resolved, mod.exports);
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

const { validateClassification } = loadTS('lib/classification.ts');
const locationOptions = { requireProjectWarehouse: true };
function locationQuery(project, warehouse) {
 return async (sql, params) => {
  assert.equal(params[1], 'co');
  if (sql.includes('FROM projects')) return project && params[0] === 'p1' ? [project] : [];
  if (sql.includes('FROM warehouses')) return warehouse && params[0] === 'w1' ? [warehouse] : [];
  return [];
 };
}
test('PO requires both project and warehouse and rejects inactive or unrelated masters', async () => {
 const q = locationQuery({status:'ACTIVE'},{status:'ACTIVE',projectId:'p1',shared:0});
 await assert.rejects(validateClassification(q,'co',{warehouseId:'w1'},locationOptions),{status:400,message:'Project is required'});
 await assert.rejects(validateClassification(q,'co',{projectId:'p1'},locationOptions),{status:400,message:'Warehouse is required'});
 await assert.rejects(validateClassification(q,'co',{projectId:'p1',warehouseId:'other'},locationOptions),{status:400});
 await assert.rejects(validateClassification(locationQuery({status:'SUSPENDED'},{projectId:'p1'}),'co',{projectId:'p1',warehouseId:'w1'},locationOptions),{status:400,message:'Selected project is not active'});
 await assert.rejects(validateClassification(locationQuery({status:'ACTIVE'},{projectId:'p1',status:'ARCHIVED'}),'co',{projectId:'p1',warehouseId:'w1'},locationOptions),{status:400,message:'Selected warehouse is not active'});
 await assert.rejects(validateClassification(locationQuery({status:'ACTIVE'},{projectId:'p2',shared:0}),'co',{projectId:'p1',warehouseId:'w1'},locationOptions),{status:400,message:'Warehouse does not belong to the selected project'});
 await assert.rejects(validateClassification(locationQuery({status:'ACTIVE'},{projectId:null,shared:0}),'co',{projectId:'p1',warehouseId:'w1'},locationOptions),{status:400});
 assert.deepEqual(await validateClassification(q,'co',{projectId:'p1',warehouseId:'w1'},locationOptions),{projectId:'p1',warehouseId:'w1'});
 assert.deepEqual(await validateClassification(locationQuery({status:'ACTIVE'},{status:'ACTIVE',projectId:null,shared:1}),'co',{projectId:'p1',warehouseId:'w1'},locationOptions),{projectId:'p1',warehouseId:'w1'});
 assert.match(read('app/api/po/route.ts'),/requireProjectWarehouse: true/);
 assert.match(read('app/po/page.tsx'),/Warehouse \*/);
});

test('GRN protects against duplicate or unlinked PO lines and mismatched products before posting', () => {
 const create=read('app/api/grn/route.ts');
 const post=read('app/api/grn/[id]/route.ts');
 assert.match(create,/new Set\(linked\).size !== linked.length/);
 assert.match(create,/poId && items.some\(item => !item.poItemId\)/);
 assert.match(create,/String\(poItem.productId\) !== item.productId/);
 assert.match(post,/receivedByLine.get\(key\)/);
 assert.match(post,/if \(received > outstanding/);
 assert.match(post,/GRN unit rate must match approved PO rate/);
});
const { computeInvoiceMatch } = loadTS('lib/supplierInvoiceMatch.ts');
function mockInvoiceDb({ explicitPo='po1', grnPo='po1', quantities=[3,3], supplier='s1' }={}) {
 return {query:async(sql)=>{
  if (sql.includes('FROM supplier_invoices WHERE id = ? AND companyId = ?') && sql.includes('SELECT id, docNo, status')) return [[{id:'si1',docNo:'SI-1',status:'DRAFT',supplierId:supplier,supplierName:'Supplier',grnId:'g1',poId:explicitPo}],null];
  if (sql.includes('FROM supplier_invoice_items WHERE invoiceId')) return [quantities.map(quantity=>({productId:'p1',productName:'Item',quantity:String(quantity),rate:'10',taxPercent:'18',unit:'PCS'})),null];
  if (sql.includes('FROM grn_receipts')) return [[{id:'g1',docNo:'GRN-1',status:'POSTED',supplierId:'s1',poId:grnPo}],null];
  if (sql.includes('FROM purchase_orders')) return [[{id:explicitPo,docNo:'PO-1',status:'ISSUED',supplierId:'s1'}],null];
  if (sql.includes('FROM grn_items')) return [[{productId:'p1',received:'5',accepted:'5',returned:'0',unit:'PCS'}],null];
  if (sql.includes('FROM purchase_order_items')) return [[{productId:'p1',rate:'10',taxPercent:'18',orderedQty:'5'}],null];
  return [[],null];
 }};
}
test('3-way match blocks aggregate overbilling and a different GRN purchase order',async()=>{
 const excess=await computeInvoiceMatch(mockInvoiceDb(),'co','si1');
 assert.equal(excess.ok,false);
 assert.ok(excess.blockers.some(b=>b.code==='QTY_OVER_GRN'));
 const mismatched=await computeInvoiceMatch(mockInvoiceDb({explicitPo:'po2',quantities:[1]}),'co','si1');
 assert.ok(mismatched.blockers.some(b=>b.code==='PO_GRN_MISMATCH'));
 const noSupplier=await computeInvoiceMatch(mockInvoiceDb({supplier:null,quantities:[1]}),'co','si1');
 assert.ok(noSupplier.blockers.some(b=>b.code==='NO_SUPPLIER'));
 assert.equal((await computeInvoiceMatch(mockInvoiceDb({quantities:[2,3]}),'co','si1')).ok,true);
 assert.match(read('app/api/supplier-invoices/route.ts'),/invoice PO does not match the linked GRN/);
});

const { resolveGstSlabSelection } = loadTS('lib/gst.ts');
test('GST slab dropdown syncs with saved rate percent / slab id (legacy DMR edit rows)', () => {
 const rates = [{ id: 'gst18', ratePercent: '18.0000', name: 'GST 18%' }, { id: 'gst12', ratePercent: '12.0000', name: 'GST 12%' }];
 assert.equal(resolveGstSlabSelection(rates, '18.0000', ''), 'gst18');
 assert.equal(resolveGstSlabSelection(rates, 'gst12', ''), 'gst12');
 assert.equal(resolveGstSlabSelection(rates, '', 'gst18'), '');
 assert.equal(resolveGstSlabSelection(rates, '5', 'gst18'), '');
 assert.equal(resolveGstSlabSelection(rates, 'not-a-rate', 'gst18'), '');
 assert.equal(resolveGstSlabSelection([{ id: 'a', ratePercent: 18 }, { id: 'b', ratePercent: 18 }], '18', 'b'), 'b');
 const ui = read('components/GstSlabSelect.tsx');
 assert.match(ui, /resolveGstSlabSelection\(applicable, value, prev\)/);
 assert.match(ui, /useEffect\(\(\) => \{[\s\S]*?setSelectedId/);
});

test('DMR create attachments snapshot picked files before clearing the input', () => {
 const page = read('app/dmr/page.tsx');
 assert.match(page, /const queuePendingFiles = async \(e: React\.ChangeEvent<HTMLInputElement>\) => \{\s*const files = Array\.from\(e\.target\.files \?\? \[\]\);\s*e\.target\.value = '';[\s\S]*?await prepareUpload\(file\); setPendingFiles\(\(p\) => \[\.\.\.p, ready\]\)/);
 assert.equal((page.match(/onChange=\{queuePendingFiles\}/g) || []).length, 2);
 assert.doesNotMatch(page, /setPendingFiles\(\(p\) => \[\.\.\.p, \.\.\.Array\.from\(e\.target\.files!\)\]\)/);
});
