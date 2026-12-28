// Actual warehouse route handlers against an isolated in-memory SQLite fixture.
// No live tenant data, credentials, or externally reachable database is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import ts from 'typescript';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
function loadTS(path, dependencies = {}) {
  const mod = { exports: {} };
  const js = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'module', 'exports', js)(
    key => key in dependencies ? dependencies[key] : require(key), mod, mod.exports,
  );
  return mod.exports;
}

const { warehouseFormValues } = loadTS('lib/warehouseForm.ts');
const capacity = loadTS('lib/warehouseCapacity.ts');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE projects (id TEXT, companyId TEXT, name TEXT, code TEXT, PRIMARY KEY(id, companyId));
    CREATE TABLE warehouses (
      id TEXT, companyId TEXT, name TEXT, code TEXT COLLATE NOCASE, warehouseType TEXT, location TEXT,
      address TEXT, manager TEXT, capacity REAL, capacityUnit TEXT, capacityMode TEXT,
      warningThreshold INTEGER, enforcement TEXT, currentUsage REAL, binTracking INTEGER,
      status TEXT, projectId TEXT, shared INTEGER, createdAt TEXT, updatedAt TEXT, archivedAt TEXT,
      PRIMARY KEY(id, companyId), UNIQUE(companyId, code)
    );
    CREATE TABLE inventory (warehouseId TEXT, companyId TEXT, availableQuantity REAL, reservedQuantity REAL,
      damagedQuantity REAL, lostQuantity REAL, totalQuantity REAL);
    CREATE TABLE stock_allocations (warehouseId TEXT, companyId TEXT);
    CREATE TABLE stock_ledger (warehouseId TEXT, companyId TEXT);
    INSERT INTO projects VALUES ('p1', 'co', 'Main Project', 'P1'), ('p1', 'other', 'Foreign Project', 'P2');
  `);
  const d1 = {
    d1Query: async (sql, values = []) => db.prepare(sql).all(...values),
    d1Run: async (sql, values = []) => db.prepare(sql).run(...values),
  };
  const readModel = loadTS('lib/warehouseReadModel.ts', {
    '@/lib/d1': d1,
    '@/lib/warehouseCapacity': capacity,
  });
  const deps = {
    '@/lib/tenantHandler': { tenantHandler: handler => handler },
    'next/server': { NextResponse: { json: (data, init) => Response.json(data, init) } },
    '@/lib/d1': d1,
    '@/lib/rbac': { getAuthUser: async () => ({ companyId: 'co', id: 'test-user' }) },
    '@/lib/auditLog': { writeAuditLog: async () => {}, getAuditUser: async () => ({ userId: 'test-user', userName: 'QA' }), getClientIp: () => '127.0.0.1' },
    '@/lib/warehouseCapacity': capacity,
    '@/lib/warehouseReadModel': readModel,
  };
  const collection = loadTS('app/api/warehouses/route.ts', deps);
  const individual = loadTS('app/api/warehouses/[id]/route.ts', deps);
  const form = { ...warehouseFormValues(null, 'p1'), name: 'QA Warehouse', code: 'QA-1', location: 'QA Site', capacity: 50 };
  const context = id => ({ params: Promise.resolve({ id }) });
  const request = body => ({ json: async () => body });
  const create = async () => {
    const response = await collection.POST(request(form));
    assert.equal(response.status, 201, await response.clone().text());
    return response.json();
  };
  return { db, readModel, collection, individual, form, context, request, create };
}

test('warehouse edit serializes only editable fields; never includes tenant identity or calculated fields', () => {
  const row = {
    ...warehouseFormValues(null, 'p1'), name: 'QA Warehouse', code: 'QA-1', capacity: 50,
    companyId: 'co', tenantId: 'tenant', portal: 'tenant', database: 'db', id: 'wh',
    computedUsage: 10, remainingCapacity: 40, projectName: 'Main Project', createdAt: 'old',
    shared: 0, currentUsage: 10,
  };
  const form = warehouseFormValues(row);
  form.capacity = 60;
  form.manager = 'QA Manager';
  const payload = JSON.parse(JSON.stringify(warehouseFormValues(form)));
  assert.deepEqual(payload, { ...warehouseFormValues(null, 'p1'), name: 'QA Warehouse', code: 'QA-1', capacity: 60, manager: 'QA Manager' });
  for (const key of ['companyId', 'tenantId', 'portal', 'database', 'id', 'computedUsage', 'remainingCapacity', 'projectName', 'shared', 'createdAt', 'currentUsage']) {
    assert.ok(!Object.hasOwn(payload, key), key);
  }
  assert.equal(warehouseFormValues({ projectId: null }, 'p1').projectId, '');
});

test('POST returns canonical project name and physical capacity immediately, before reloading', async () => {
  const f = fixture();
  try {
    const created = await f.create();
    assert.equal(created.projectId, 'p1');
    assert.equal(created.projectName, 'Main Project');
    assert.equal(created.projectCode, 'P1');
    assert.equal(created.computedUsage, 0);
    assert.equal(created.remainingCapacity, 50);
    assert.equal(created.utilizationPercent, 0);
    const list = await f.collection.GET({ nextUrl: new URL('https://qa.test/api/warehouses') });
    assert.equal(list.status, 200);
    assert.deepEqual(await list.json(), [created]);
  } finally { f.db.close(); }
});

test('PUT updates manager/capacity from sanitized form and returns canonical metrics without another fetch', async () => {
  const f = fixture();
  try {
    const original = await f.create();
    f.db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?, ?, ?, ?)').run(original.id, 'co', 8, 2, 1, 100, 11);
    f.db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?, ?, ?, ?)').run(original.id, 'other', 800, 20, 30, 0, 850);
    const form = warehouseFormValues(original);
    form.manager = 'Synthetic QA Manager';
    form.capacity = 60;
    const updated = await f.individual.PUT(f.request(warehouseFormValues(form)), f.context(original.id));
    assert.equal(updated.status, 200, await updated.clone().text());
    const row = await updated.json();
    assert.equal(row.manager, 'Synthetic QA Manager');
    assert.equal(row.capacity, 60);
    assert.equal(row.projectName, 'Main Project');
    assert.equal(row.computedUsage, 11);
    assert.equal(row.remainingCapacity, 49);
    assert.equal(row.utilizationPercent, 18.3);
    const list = await f.collection.GET({ nextUrl: new URL('https://qa.test/api/warehouses') });
    assert.deepEqual(await list.json(), [row]);
  } finally { f.db.close(); }
});

test('read model scopes both warehouse ownership and project join by company', async () => {
  const f = fixture();
  try {
    const original = await f.create();
    assert.equal(await f.readModel.readWarehouseSummary('other', original.id), null);
    f.db.prepare('UPDATE warehouses SET projectId = ? WHERE id = ? AND companyId = ?').run('foreign-only', original.id, 'co');
    f.db.exec("INSERT INTO projects VALUES ('foreign-only', 'other', 'Foreign-only name', 'FOREIGN')");
    const row = await f.readModel.readWarehouseSummary('co', original.id);
    assert.equal(row.projectName, null);
    assert.equal(row.projectCode, null);
  } finally { f.db.close(); }
});

test('archive and restore do not drop project and capacity display metadata', async () => {
  const f = fixture();
  try {
    const original = await f.create();
    const archived = await f.individual.DELETE({}, f.context(original.id));
    assert.equal(archived.status, 200);
    const row = await archived.json();
    assert.equal(row.status, 'ARCHIVED');
    assert.equal(row.projectName, 'Main Project');
    assert.equal(row.remainingCapacity, 50);
    const restored = await f.individual.PUT(f.request({ status: 'ACTIVE' }), f.context(original.id));
    assert.equal(restored.status, 200);
    const active = await restored.json();
    assert.equal(active.status, 'ACTIVE');
    assert.equal(active.archivedAt, null);
    assert.equal(active.projectName, 'Main Project');
    assert.equal(active.remainingCapacity, 50);
  } finally { f.db.close(); }
});

test('UI uses the allowlist both on form initialization and submission; tenant security stays enforced', () => {
  const ui = read('app/warehouses/page.tsx');
  assert.match(ui, /useState\(\(\) => warehouseFormValues\(warehouse, singleProjectId\)\)/);
  assert.match(ui, /body: JSON\.stringify\(warehouseFormValues\(formData\)\)/);
  assert.match(read('lib/tenantHandler.ts'), /'companyId' in body\|\|'tenantId' in body\|\|'portal' in body\|\|'database' in body/);
});

test('PUT persists normalized code and type for an unused warehouse, and omission preserves them', async () => {
  const f = fixture();
  try {
    const original = await f.create();
    const updated = await f.individual.PUT(f.request({ code: '  qa-new  ', warehouseType: 'SITE' }), f.context(original.id));
    assert.equal(updated.status, 200, await updated.clone().text());
    const row = await updated.json();
    assert.equal(row.code, 'QA-NEW');
    assert.equal(row.warehouseType, 'SITE');
    const reread = await f.individual.GET({}, f.context(original.id));
    assert.equal((await reread.json()).code, 'QA-NEW');
    const partial = await f.individual.PUT(f.request({ manager: 'QA' }), f.context(original.id));
    assert.equal(partial.status, 200);
    const saved = await partial.json();
    assert.equal(saved.code, 'QA-NEW');
    assert.equal(saved.warehouseType, 'SITE');
  } finally { f.db.close(); }
});

test('PUT rejects duplicate code including archived records, permits same code in another company, and preserves fields on rejection', async () => {
  const f = fixture();
  try {
    const original = await f.create();
    f.db.prepare("INSERT INTO warehouses (id,companyId,code,status) VALUES (?,?,?,?)").run('other-warehouse', 'co', 'TAKEN', 'ARCHIVED');
    f.db.prepare("INSERT INTO warehouses (id,companyId,code,status) VALUES (?,?,?,?)").run('foreign-warehouse', 'other', 'FOREIGN', 'ACTIVE');
    const duplicate = await f.individual.PUT(f.request({ code: 'taken', warehouseType: 'SITE' }), f.context(original.id));
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error, 'Warehouse code already exists');
    const unchanged = await (await f.individual.GET({}, f.context(original.id))).json();
    assert.equal(unchanged.code, original.code);
    assert.equal(unchanged.warehouseType, original.warehouseType);
    const valid = await f.individual.PUT(f.request({ code: 'foreign', warehouseType: 'SITE' }), f.context(original.id));
    assert.equal(valid.status, 200);
    assert.equal((await valid.json()).code, 'FOREIGN');
    const same = await f.individual.PUT(f.request({ code: 'foreign' }), f.context(original.id));
    assert.equal(same.status, 200);
  } finally { f.db.close(); }
});

test('PUT rejects an invalid type or erasing an existing warehouse code, and rejects foreign warehouse target', async () => {
  const f = fixture();
  try {
    const original = await f.create();
    for (const patch of [{ code: '   ' }, { warehouseType: 'UNKNOWN' }, { warehouseType: null }]) {
      const result = await f.individual.PUT(f.request(patch), f.context(original.id));
      assert.equal(result.status, 400, await result.clone().text());
    }
    f.db.prepare("INSERT INTO warehouses (id,companyId,code,status) VALUES (?,?,?,?)").run('foreign-only', 'other', 'FOREIGN', 'ACTIVE');
    assert.equal((await f.individual.PUT(f.request({ code: 'NEW' }), f.context('foreign-only'))).status, 404);
    assert.equal(f.db.prepare("SELECT code FROM warehouses WHERE id = 'foreign-only'").get().code, 'FOREIGN');
    assert.equal((await (await f.individual.GET({}, f.context(original.id))).json()).code, original.code);
  } finally { f.db.close(); }
});

for (const history of ['inventory', 'stock_ledger', 'stock_allocations']) {
  test(`PUT prevents code/type changes with existing ${history} but permits unchanged identity and ordinary edits`, async () => {
    const f = fixture();
    try {
      const original = await f.create();
      if (history === 'inventory') {
        f.db.prepare('INSERT INTO inventory VALUES (?, ?, ?, ?, ?, ?, ?)').run(original.id, 'co', 0, 2, 0, 0, 2);
      } else {
        f.db.prepare(`INSERT INTO ${history} VALUES (?, ?)`).run(original.id, 'co');
      }
      for (const patch of [{ code: 'QA-CHANGED' }, { warehouseType: 'SITE' }]) {
        const response = await f.individual.PUT(f.request({ ...patch, manager: 'Not saved' }), f.context(original.id));
        assert.equal(response.status, 409, await response.clone().text());
      }
      const unchanged = await (await f.individual.GET({}, f.context(original.id))).json();
      assert.equal(unchanged.code, original.code);
      assert.equal(unchanged.warehouseType, original.warehouseType);
      assert.equal(unchanged.manager, original.manager);
      const valid = await f.individual.PUT(f.request({ code: original.code, warehouseType: original.warehouseType, manager: 'QA' }), f.context(original.id));
      assert.equal(valid.status, 200);
      assert.equal((await valid.json()).manager, 'QA');
    } finally { f.db.close(); }
  });
}
