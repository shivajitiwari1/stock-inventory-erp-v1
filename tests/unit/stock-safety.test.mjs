import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import * as productCategory from '../../lib/productCategory.ts';
const read = p => fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
function load(path, overrides = {}) {
  const code=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const mod={exports:{}};
  const deps={
    '@/lib/tenantHandler':{tenantHandler:f=>f},
    '@/lib/productCategory':productCategory,
    'next/server':{NextResponse:Response},
    '@/lib/rbac':{getAuthUser:async()=>({companyId:'company-1'}),requirePermission:()=>{}},
    '@/lib/d1':{d1Query:async()=>{throw Error('Unexpected read')},d1Run:async()=>{throw Error('Unexpected write')},withTransaction:async()=>{throw Error('Unexpected transaction')}},
    ...overrides
  };
  new Function('require','module','exports',code)(name=>{assert.ok(name in deps,'Missing dependency: '+name);return deps[name]},mod,mod.exports);
  return mod.exports;
}
const context={params:Promise.resolve({id:'p1'})};
test('inventory projection cannot be created, edited or deleted directly',async()=>{
 const collection=load('app/api/inventory/route.ts');
 const row=load('app/api/inventory/[id]/route.ts');
 for(const method of [collection.POST,row.PUT,row.DELETE]){
  const res=await method({},context);
  assert.equal(res.status,405);
  assert.match(await res.text(),/read-only/);
 }
});
function fakeProductDelete({exists=true,stock=false,history=false,fkError=false}={}){
 const statements=[];
 const conn={query:async(sql,params)=>{
  statements.push({sql,params});
  if(sql.startsWith('SELECT id FROM products')) return [exists?[{id:'p1'}]:[]];
  if(sql.startsWith('SELECT id FROM inventory')) return [stock?[{id:'inv'}]:[]];
  if(sql.startsWith('SELECT 1 FROM')) return [history?[{exists:1}]:[]];
  if(sql.startsWith('DELETE FROM products')&&fkError)throw Object.assign(Error('FK'),{code:'23503'});
  if(sql.startsWith('DELETE')) return [{affectedRows:1}];
  throw Error('Unexpected SQL');
 }};
 const {DELETE}=load('app/api/products/[id]/route.ts',{'@/lib/d1':{withTransaction:fn=>fn(conn)}});
 return {statements,run:()=>DELETE({},context)};
}
test('product deletion rejects stock, history and unknown tenant product before any writes',async()=>{
 for(const [options,status] of [[{exists:false},404],[{stock:true},409],[{history:true},409]]){
  const {statements,run}=fakeProductDelete(options);
  assert.equal((await run()).status,status);
  assert.ok(statements.every(x=>!x.sql.startsWith('DELETE')));
  assert.deepEqual(statements[0].params,['p1','company-1']);
 }
});
test('only unused product and zero balance rows may be removed; stock history is never deleted',async()=>{
 const {statements,run}=fakeProductDelete();
 assert.equal((await run()).status,200);
 const writes=statements.filter(x=>x.sql.startsWith('DELETE'));
 assert.equal(writes.length,2);
 assert.deepEqual(writes.map(x=>x.sql),[
 'DELETE FROM inventory WHERE productId = ? AND companyId = ?',
 'DELETE FROM products WHERE id = ? AND companyId = ?']);
 assert.ok(writes.every(x=>x.params.join(',')==='p1,company-1'));
 const history=statements.find(x=>x.sql.startsWith('SELECT 1 FROM'));
 for(const name of ['stock_ledger','stock_movements','purchase_order_items','supplier_invoice_items','grn_items','stock_reservation_items'])assert.ok(history.sql.includes('FROM '+name));
 assert.equal((await fakeProductDelete({fkError:true}).run()).status,409);
});
test('legacy stock-management screen links to authorized adjustment and displays project',()=>{
 const src=read('app/stock-management/page.tsx');
 assert.match(src,/href="\/stock-adjustment"/);
 assert.match(src,/Project Name/);
 assert.doesNotMatch(src,/method: 'PUT'/);
 assert.match(src,/Number\(item.availableQuantity/);
});

test('posted material issues cannot be edited or deleted via legacy routes', async()=>{
 const api=load('app/api/stock-issues/[id]/route.ts');
 for(const action of [api.PUT,api.DELETE]){
  const res=await action({},context);
  assert.equal(res.status,405);
  assert.match(await res.text(),/Material Return/);
 }
});
test('new material issues require project and date, whole quantities and no pre-existing return', async()=>{
 const api=load('app/api/stock-issues/route.ts',{
  '@/services/stockService':{postStockEvent:async()=>{throw Error('Unexpected write')}},
  '@/lib/inventoryClassification':{
   validateInventoryClassification:async()=>{throw Error('Unexpected classification validation')},
   resolveEffectiveProjectId:async()=>{throw Error('Unexpected project lookup')},
   getWeightedAvgCost:async()=>{throw Error('Unexpected cost lookup')},
   applyInventoryClassificationColumns:async()=>{throw Error('Unexpected classification write')},
  },
  '@/lib/validation':{
   asId:v=>typeof v==='string'&&v?v:null,asString:v=>typeof v==='string'&&v?v:null,
   asPositiveNumber:v=>Number(v)>0?Number(v):null,asNonNegativeNumber:v=>Number(v)>=0?Number(v):null,
   asDateString:v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null
  },
 });
 const base={productId:'p1',warehouseId:'w1',projectId:'pr1',contractorId:'c1',quantity:2,issueDate:'2026-12-24'};
 for(const changes of [{projectId:null},{issueDate:null},{quantity:1.5},{status:'Fully Returned'},{returnedQty:1}]){
  const res=await api.POST({json:async()=>({...base,...changes})});
  assert.equal(res.status,400);
 }
});
test('material issue list consumes pagination and shows warehouse and project',()=>{
 const page=read('app/stock-issues/page.tsx');
 assert.match(page,/Array\.isArray\(data\.rows\)/);
 assert.match(page,/Project Name/);
 assert.match(page,/Warehouse/);
 assert.doesNotMatch(page,/method:\s*['"]DELETE|method:\s*['"]PUT/);
});
