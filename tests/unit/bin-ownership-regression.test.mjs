// Actual master route handlers, isolated in-memory DB. No live tenant or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function loadTS(file, dependencies = {}) {
  const src = readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
  const mod = { exports: {} };
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', js)(
    key => key in dependencies ? dependencies[key] : require(key), mod, mod.exports,
  );
  return mod.exports;
}
const masters = loadTS('lib/masters.ts', { './validation': loadTS('lib/validation.ts') });
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE warehouses (id TEXT, companyId TEXT, PRIMARY KEY(id,companyId));
    CREATE TABLE warehouse_locations (id TEXT, companyId TEXT, warehouseId TEXT, PRIMARY KEY(id,companyId));
    CREATE TABLE bins (id TEXT, companyId TEXT, code TEXT, name TEXT, status TEXT, warehouseId TEXT,
      locationId TEXT, rack TEXT, shelf TEXT, level TEXT, binType TEXT, capacity REAL, capacityUnit TEXT,
      PRIMARY KEY(id,companyId), UNIQUE(companyId,code));
    CREATE TABLE bin_stock (binId TEXT, companyId TEXT, totalQuantity REAL);
    CREATE TABLE stock_ledger (binId TEXT, companyId TEXT, warehouseId TEXT);
    INSERT INTO warehouses VALUES ('w1','co'),('w2','co'),('foreign','other');
    INSERT INTO warehouse_locations VALUES ('l1','co','w1'),('l2','co','w2'),('foreign-l','other','foreign'),('l-unused','co','w1'),('l-unused','other','foreign');
    INSERT INTO bins (id,companyId,code,name,status,warehouseId,locationId,binType) VALUES
      ('used','co','USED','Occupied','ACTIVE','w1','l1','GENERAL'),
      ('history','co','HISTORY','Historical','ACTIVE','w1','l1','GENERAL'),
      ('empty','co','EMPTY','Empty','ACTIVE','w1','l1','GENERAL'),
      ('empty','other','EMPTY','Foreign bin','ACTIVE','foreign','foreign-l','GENERAL');
    INSERT INTO bin_stock VALUES ('used','co',3),('history','co',0),('empty','other',20);
    INSERT INTO stock_ledger VALUES ('history','co','w1'),('empty','other','foreign');
  `);
  const deps = {
    '@/lib/controlDb': { context: () => assert.fail('Bin operations should use the tenant fixture') },
    '@/lib/tenantHandler': { tenantHandler: fn => fn },
    'next/server': { NextResponse: { json: (data, init) => Response.json(data, init) } },
    '@/lib/d1': {
      d1Query: async (sql, params=[]) => db.prepare(sql).all(...params),
      d1Run: async (sql, params=[]) => db.prepare(sql).run(...params),
    },
    '@/lib/rbac': {
      getAuthUser: async () => ({ id:'qa', companyId:'co' }),
      requirePermission: () => {},
      handleApiError: err => Response.json({ error: String(err.message ?? err) }, { status: 500 }),
    },
    '@/lib/masters': masters,
  };
  const single = loadTS('app/api/masters/[entity]/[id]/route.ts', deps);
  const collection = loadTS('app/api/masters/[entity]/route.ts', deps);
  const ctx = id => ({ params: Promise.resolve({ entity:'bins', id }) });
  const request = body => ({ json: async () => body });
  return {
    db,
    row: (id, companyId='co') => db.prepare('SELECT * FROM bins WHERE id=? AND companyId=?').get(id,companyId),
    put: (id, body) => single.PUT(request(body),ctx(id)),
    post: body => collection.POST(request(body),ctx()),
    archive: id => single.DELETE({},ctx(id)),
    moveLocation: (id, warehouseId) => single.PUT(request({ warehouseId }),{params:Promise.resolve({entity:'warehouse-locations',id})}),
    location: (id, companyId='co') => db.prepare('SELECT * FROM warehouse_locations WHERE id=? AND companyId=?').get(id,companyId),
    count: () => db.prepare("SELECT COUNT(*) AS n FROM bins WHERE companyId='co'").get().n,
  };
}
async function withFixture(fn) {
  const f = fixture();
  try { await fn(f); } finally { f.db.close(); }
}

test('occupied bin cannot be reassigned to another warehouse; balances and prior assignment unchanged', () => withFixture(async f => {
  const before = f.row('used');
  const response = await f.put('used',{warehouseId:'w2',locationId:'l2',name:'Changed'});
  assert.equal(response.status,409,await response.clone().text());
  assert.deepEqual(f.row('used'),before);
  assert.equal(f.db.prepare("SELECT totalQuantity FROM bin_stock WHERE binId='used' AND companyId='co'").get().totalQuantity,3);
}));
test('zero-balance bin with stock history cannot change warehouse; history unchanged', () => withFixture(async f => {
  const before=f.row('history');
  const response=await f.put('history',{warehouseId:'w2',locationId:'l2'});
  assert.equal(response.status,409,await response.clone().text());
  assert.deepEqual(f.row('history'),before);
  assert.equal(f.db.prepare("SELECT warehouseId FROM stock_ledger WHERE binId='history' AND companyId='co'").get().warehouseId,'w1');
}));
test('historical bin cannot detach its warehouse with null or blank value', () => withFixture(async f => {
  const before=f.row('history');
  for (const warehouseId of [null,'']) {
    const response=await f.put('history',{warehouseId,locationId:null});
    assert.equal(response.status,409,await response.clone().text());
    assert.deepEqual(f.row('history'),before);
  }
}));
test('unused bin can move to a valid location in another warehouse despite same ID history in another tenant', () => withFixture(async f => {
  const foreign=f.row('empty','other');
  const response=await f.put('empty',{warehouseId:'w2',locationId:'l2'});
  assert.equal(response.status,200,await response.clone().text());
  assert.deepEqual([f.row('empty').warehouseId,f.row('empty').locationId],['w2','l2']);
  assert.deepEqual(f.row('empty','other'),foreign);
}));
test('same-company location from the wrong warehouse is rejected on create', () => withFixture(async f => {
  const n=f.count();
  const response=await f.post({code:'NEW',name:'New bin',warehouseId:'w1',locationId:'l2'});
  assert.equal(response.status,400,await response.clone().text());
  assert.equal(f.count(),n);
}));
test('location without its owning warehouse is rejected on create', () => withFixture(async f => {
  const n=f.count();
  const response=await f.post({code:'NEW',name:'New bin',locationId:'l1'});
  assert.equal(response.status,400,await response.clone().text());
  assert.equal(f.count(),n);
}));
test('warehouse-only edit cannot leave the old warehouse location attached', () => withFixture(async f => {
  const before=f.row('empty');
  const response=await f.put('empty',{warehouseId:'w2'});
  assert.equal(response.status,400,await response.clone().text());
  assert.deepEqual(f.row('empty'),before);
}));
test('location-only edit cannot attach a different warehouse location', () => withFixture(async f => {
  const before=f.row('empty');
  const response=await f.put('empty',{locationId:'l2'});
  assert.equal(response.status,400,await response.clone().text());
  assert.deepEqual(f.row('empty'),before);
}));
test('valid optional location clear and metadata-only rename on historical bin remain allowed', () => withFixture(async f => {
  let response=await f.put('history',{name:'Renamed history'});
  assert.equal(response.status,200,await response.clone().text());
  response=await f.put('history',{locationId:''});
  assert.equal(response.status,200,await response.clone().text());
  const row=f.row('history');
  assert.deepEqual([row.warehouseId,row.locationId,row.name],['w1',null,'Renamed history']);
}));
test('valid create with same-warehouse location or absent optional location succeeds', () => withFixture(async f => {
  const n=f.count();
  for (const [code,locationId] of [['NEW','l1'],['NOLOC',null]]) {
    const response=await f.post({code,name:code,warehouseId:'w1',locationId});
    assert.equal(response.status,201,await response.clone().text());
    const row=await response.json();
    assert.deepEqual([row.warehouseId,row.locationId],['w1',locationId]);
  }
  assert.equal(f.count(),n+2);
}));
test('foreign warehouse/location rejection remains intact on update and create', () => withFixture(async f => {
  const before=f.row('empty'), foreign=f.row('empty','other'), count=f.count();
  assert.equal((await f.put('empty',{warehouseId:'foreign',locationId:null})).status,400);
  assert.equal((await f.put('empty',{locationId:'foreign-l'})).status,400);
  assert.equal((await f.post({code:'NO',name:'No',warehouseId:'w1',locationId:'foreign-l'})).status,400);
  assert.deepEqual(f.row('empty'),before);
  assert.deepEqual(f.row('empty','other'),foreign);
  assert.equal(f.count(),count);
}));
test('existing archive checks still deny occupied/history bins and permit never-used bin', () => withFixture(async f => {
  assert.equal((await f.archive('used')).status,409);
  assert.equal((await f.archive('history')).status,409);
  assert.equal((await f.archive('empty')).status,200);
  assert.equal(f.row('used').status,'ACTIVE');
  assert.equal(f.row('history').status,'ACTIVE');
  assert.equal(f.row('empty').status,'INACTIVE');
  assert.equal(f.row('empty','other').status,'ACTIVE');
}));

test('parent location cannot move warehouse while child bins reference it', () => withFixture(async f => {
  const before = f.location('l1'), bin = f.row('history');
  const response = await f.moveLocation('l1','w2');
  assert.equal(response.status,409,await response.clone().text());
  assert.deepEqual(f.location('l1'),before);
  assert.deepEqual(f.row('history'),bin);
}));
test('unused location can move to another warehouse, foreign row unchanged', () => withFixture(async f => {
  const foreign = f.location('l-unused','other');
  const response = await f.moveLocation('l-unused','w2');
  assert.equal(response.status,200,await response.clone().text());
  assert.equal(f.location('l-unused').warehouseId,'w2');
  assert.deepEqual(f.location('l-unused','other'),foreign);
}));
