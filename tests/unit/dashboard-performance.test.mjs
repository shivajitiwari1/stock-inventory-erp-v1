import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const asModule=src=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(src,{mode:'transform'})).toString('base64'));
const date='2026-12-20T10:00:00Z';
const fixtures={
 products:[{id:'p1',name:'Steel',sku:'ST',minQuantity:5},{id:'p2',name:'Cement',sku:'CM',minQuantity:0}],
 inventory:[{productId:'p1',warehouseId:'w1',totalQuantity:4,availableQuantity:3,lastUpdated:date},{productId:'p2',warehouseId:'w2',totalQuantity:0,availableQuantity:0,lastUpdated:date},{productId:'p1',warehouseId:'w1',totalQuantity:6,availableQuantity:6,lastUpdated:date}],
 stock_movements:[{productId:'p1',warehouseId:'w1',createdAt:date},{productId:'p3',warehouseId:'w3',createdAt:date}],
 warehouses:[{id:'w1',name:'Main'},{id:'w2',name:'Site'},{id:'w4',name:'Empty'}]
};
const mock={calls:[],fixtures};
globalThis[Symbol.for('erp.dashboard.performance.test')]=mock;
const {getDashboardData}=await asModule(read('lib/dashboard.ts').replace("import { d1Query } from '@/lib/d1';",`
const mock=globalThis[Symbol.for('erp.dashboard.performance.test')];
const d1Query=async(sql,params)=>{mock.calls.push({sql,params});const m=sql.match(/SELECT \\* FROM (\\w+)/);return m?mock.fixtures[m[1]]:sql.includes('dmr_import_rows')?[{lineCount:2,mrns:1,billTotal:100}]:[{pendingApprovals:2}]};
`));
test('linear dashboard aggregation retains existing stats, movement names and tenant filters',async()=>{
 const r=await getDashboardData('co-a');assert.equal(mock.calls.length,6);
 assert.ok(mock.calls.every(c=>c.params.every(p=>p==='co-a')));
 assert.equal(r.stats.totalStock,10);assert.equal(r.stats.availableStock,9);
 // p1 holds 3 + 6 across two rows, above its minimum of 5; p2 has none.
 assert.equal(r.stats.lowStockCount,0);assert.equal(r.stats.outOfStockCount,1);assert.equal(r.stats.totalTrackedItems,2);
 assert.deepEqual(r.warehouseDistribution,[{name:'Main',value:9},{name:'Site',value:0},{name:'Empty',value:0}]);
 assert.equal(r.recentMovements[0].productName,'Steel');assert.equal(r.recentMovements[1].productName,'Unknown Product');
 assert.equal(r.recentMovements[1].warehouseName,'w3');assert.equal(r.erp.pendingApprovals,2);assert.equal(r.erp.dmr.billTotal,100);
 assert.equal(r.stockTrend.length,3);assert.deepEqual(r.products,fixtures.products);
});
test('dashboard maps are request-local and no nested product or warehouse scans remain',()=>{
 const s=read('lib/dashboard.ts');assert.match(s,/const productById = new Map/);assert.match(s,/const availableByWarehouse = new Map/);assert.doesNotMatch(s,/products\.find\(/);assert.doesNotMatch(s,/warehouses\.find\(/);assert.doesNotMatch(s,/\.filter\(\(item: any\) => item\.warehouseId/);
});
test('warm process shares one physical pool across schema views without caching tenant marker',()=>{
 const s=read('lib/controlDb.ts');assert.match(s,/if \(globals\.erpBasePool\) return globals\.erpBasePool/);assert.match(s,/return globals\.erpBasePool = createPool/);assert.match(s,/base\(\)\.withSchema\(schema\)/);assert.match(s,/assertTenantMarker\(id, namespace, marker\)/);
});
test('stock alerts count products, including ones never stocked',async()=>{
 const before={...fixtures};
 fixtures.products=[{id:'a',name:'A',minQuantity:5},{id:'b',name:'B',minQuantity:5},{id:'never',name:'N',minQuantity:0}];
 fixtures.inventory=[{productId:'a',warehouseId:'w1',totalQuantity:0,availableQuantity:0,lastUpdated:date},{productId:'a',warehouseId:'w2',totalQuantity:0,availableQuantity:0,lastUpdated:date},{productId:'b',warehouseId:'w1',totalQuantity:4,availableQuantity:4,lastUpdated:'2026-12-21T10:00:00Z'}];
 try{
  const {stats,stockTrend}=await getDashboardData('co-a');
  assert.deepEqual([stats.outOfStockCount,stats.lowStockCount,stats.healthyItems,stats.totalTrackedItems],[2,1,0,3]);
  assert.equal(stockTrend[0].product,'B','latest change first');
 }finally{Object.assign(fixtures,before)}
});
