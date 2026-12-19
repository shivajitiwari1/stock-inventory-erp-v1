/**
 * Security verification: server-side RBAC, deny-by-default, company isolation,
 * header spoofing and session revocation.
 * Run against the running app: node tests/security/rbac-isolation.mjs
 */
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { connect } from '../helpers/db.mjs';

const base = 'http://127.0.0.1:3000';
const conn = await connect();

let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
};

const companyB = 'company_qa_b';
const users = {
  aAdmin: { id: 'usr_qa_a_admin', email: 'qa-a-admin@localhost' },
  aStaff: { id: 'usr_qa_a_staff', email: 'qa-a-staff@localhost' },
  bAdmin: { id: 'usr_qa_b_admin', email: 'qa-b-admin@localhost' },
};
const passwords = Object.fromEntries(Object.keys(users).map((k) => [k, crypto.randomUUID()]));

async function seedUser(key, role, companyId, permissions) {
  const u = users[key];
  await conn.query('DELETE FROM users WHERE id = ?', [u.id]);
  await conn.query('DELETE FROM company_memberships WHERE userId = ?', [u.id]);
  await conn.query(
    `INSERT INTO users (id, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, 0, NOW(), NOW())`,
    [u.id, `QA ${key}`, u.email, await bcrypt.hash(passwords[key], 10), role, JSON.stringify(permissions)]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
     VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
    [`mem_qa_${key}`, companyId, u.id, role, JSON.stringify(permissions)]
  );
}

async function login(email, password) {
  const res = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ email, password }),
  });
  const cookies = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  return { status: res.status, cookies };
}

const call = (cookies) => async (method, url, body, extraHeaders = {}) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', cookie: cookies, Origin: base, ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-json */ }
  return { status: res.status, data };
};

try {
  await conn.query(
    `INSERT INTO companies (id, code, name) VALUES (?, 'QA-B', 'QA Company B')
     ON DUPLICATE KEY UPDATE name = VALUES(name)`, [companyB]
  );
  const allPerms = { products: { view: true, add: true, edit: true, delete: true }, warehouses: { view: true, add: true, edit: true, delete: true }, mreq: { view: true, add: true, approve: true }, dmr: { view: true }, users: { view: true } };
  await seedUser('aAdmin', 'ADMIN', 'company_medhavya', allPerms);
  await seedUser('aStaff', 'STAFF', 'company_medhavya', { products: { view: true } });
  await seedUser('bAdmin', 'ADMIN', companyB, allPerms);

  const aAdmin = await login(users.aAdmin.email, passwords.aAdmin);
  const aStaff = await login(users.aStaff.email, passwords.aStaff);
  const bAdmin = await login(users.bAdmin.email, passwords.bAdmin);
  check('three fixture users can log in', [aAdmin, aStaff, bAdmin].every((s) => s.status === 200));

  // Product fixture for document isolation checks.
  const productFixtureId = 'prod_qa_iso_fixture';
  await conn.query('DELETE FROM products WHERE id = ?', [productFixtureId]);
  await conn.query(
    `INSERT INTO products (id, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'QA Isolation Product', 'QA-ISO-1', '', 'PCS', 0, 0, NOW(), NOW())`,
    [productFixtureId]
  );

  const A = call(aAdmin.cookies);
  const S = call(aStaff.cookies);
  const B = call(bAdmin.cookies);

  // ── RBAC deny-by-default ──
  check('staff without permission denied /api/users (403)', (await S('GET', '/api/users')).status === 403);
  check('staff with products.view allowed /api/products (200)', (await S('GET', '/api/products')).status === 200);
  check('staff without products.add denied create (403)', (await S('POST', '/api/products', { name: 'x' })).status === 403);
  check('unmapped API path denied (403)', (await A('GET', '/api/secret-admin')).status === 403);
  check('denied audit-logs for staff (403)', (await S('GET', '/api/audit-logs')).status === 403);
  check('page /users redirects unauthorized user', (await S('GET', '/users')).status === 307);

  // ── Cross-company isolation ──
  const productA = await A('GET', '/api/products');
  const mreqCreate = await A('POST', '/api/mreq', { projectSite: 'QA Iso', items: [] });
  check('MREQ rejects empty items (400)', mreqCreate.status === 400);

  const created = await A('POST', '/api/mreq', { projectSite: 'QA Iso', items: [{ productId: productFixtureId, requestedQty: 1 }] });
  const mreqId = created.data?.id;
  check('company A creates MREQ', created.status === 201, created);

  const crossRead = await B('GET', `/api/mreq/${mreqId}`);
  check('company B cannot read company A MREQ by ID (404)', crossRead.status === 404, crossRead.status);

  const crossList = await B('GET', '/api/mreq');
  const leaked = (crossList.data?.rows ?? []).some((r) => r.id === mreqId);
  check('company B list does not contain company A MREQ', !leaked);

  const dmrB = await B('GET', '/api/dmr/rows');
  check('company B sees zero DMR rows', dmrB.status === 200 && dmrB.data?.total === 0, dmrB.data?.total);

  const spoofCompany = await A('GET', '/api/mreq', undefined, { 'x-company-id': companyB });
  const seesOwn = (spoofCompany.data?.rows ?? []).some((r) => r.id === mreqId);
  check('spoofed x-company-id header ignored (company comes from membership)', seesOwn);

  check('company A products endpoint ok', productA.status === 200);

  // ── Legacy table cross-company isolation (products / warehouses) ──
  const legacyProductId = 'prod_qa_legacy_a';
  const legacyWarehouseId = 'wh_qa_legacy_a';
  await conn.query(
    `INSERT INTO products (id, companyId, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'company_medhavya', 'QA Legacy A', 'QA-LEG-A', '', 'PCS', 0, 0, NOW(), NOW())
     ON DUPLICATE KEY UPDATE name = VALUES(name)`, [legacyProductId]
  );
  await conn.query(
    `INSERT INTO warehouses (id, companyId, name, status, createdAt, updatedAt)
     VALUES (?, 'company_medhavya', 'QA WH A', 'ACTIVE', NOW(), NOW())
     ON DUPLICATE KEY UPDATE name = VALUES(name)`, [legacyWarehouseId]
  );

  check('company B cannot read company A product by ID (404)', (await B('GET', `/api/products/${legacyProductId}`)).status === 404);
  check('company B cannot update company A product (404)', (await B('PUT', `/api/products/${legacyProductId}`, { name: 'hacked' })).status === 404);
  check('company B cannot delete company A product (404)', (await B('DELETE', `/api/products/${legacyProductId}`)).status === 404);
  const bProducts = await B('GET', '/api/products');
  check('company B product list excludes company A product', !(bProducts.data ?? []).some((p) => p.id === legacyProductId));
  check('company B cannot read company A warehouse (404)', (await B('GET', `/api/warehouses/${legacyWarehouseId}`)).status === 404);
  const bWarehouses = await B('GET', '/api/warehouses');
  check('company B warehouse list excludes company A warehouse', !(bWarehouses.data ?? []).some((w) => w.id === legacyWarehouseId));

  const legacyInventoryId = 'inv_qa_legacy_a';
  await conn.query(
    `INSERT INTO inventory (id, companyId, productId, warehouseId, totalQuantity, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, lastUpdated)
     VALUES (?, 'company_medhavya', ?, ?, 5, 5, 0, 0, 0, NOW())
     ON DUPLICATE KEY UPDATE availableQuantity = 5`,
    [legacyInventoryId, legacyProductId, legacyWarehouseId]
  );
  check('company B cannot read company A inventory by ID (404)', (await B('GET', `/api/inventory/${legacyInventoryId}`)).status === 404);
  check('company B cannot update company A inventory (404)', (await B('PUT', `/api/inventory/${legacyInventoryId}`, { availableQuantity: 1 })).status === 404);
  check('company B cannot delete company A inventory (404)', (await B('DELETE', `/api/inventory/${legacyInventoryId}`)).status === 404);
  const bInventory = await B('GET', '/api/inventory');
  check('company B inventory list excludes company A rows', !(bInventory.data ?? []).some((i) => i.id === legacyInventoryId));

  // ── Session revocation ──
  await conn.query('UPDATE users SET sessionVersion = sessionVersion + 1 WHERE id = ?', [users.aStaff.id]);
  check('old token rejected after session version bump (401)', (await S('GET', '/api/products')).status === 401);

  // ── Deactivation is immediate ──
  const aStaff2 = await login(users.aStaff.email, passwords.aStaff);
  await conn.query("UPDATE users SET status = 'INACTIVE' WHERE id = ?", [users.aStaff.id]);
  check('deactivated user rejected immediately (401)', (await call(aStaff2.cookies)('GET', '/api/products')).status === 401);
  await conn.query("UPDATE users SET status = 'ACTIVE' WHERE id = ?", [users.aStaff.id]);

  // ── Permission change is immediate ──
  await conn.query('UPDATE users SET permissions = ? WHERE id = ?', [JSON.stringify({}), users.aStaff.id]);
  const aStaff3 = await login(users.aStaff.email, passwords.aStaff);
  check('permission removal enforced immediately (403)', (await call(aStaff3.cookies)('GET', '/api/products')).status === 403);
} finally {
  await conn.query("DELETE FROM mreq_items WHERE mreqId IN (SELECT id FROM mreq_requests WHERE projectSite = 'QA Iso')");
  await conn.query("DELETE FROM approval_requests WHERE docType = 'MREQ' AND docId NOT IN (SELECT id FROM mreq_requests)");
  await conn.query("DELETE FROM mreq_requests WHERE projectSite = 'QA Iso'");
  await conn.query('DELETE FROM products WHERE id = ?', ['prod_qa_iso_fixture']);
  await conn.query('DELETE FROM inventory WHERE id = ?', ['inv_qa_legacy_a']);
  await conn.query('DELETE FROM products WHERE id = ?', ['prod_qa_legacy_a']);
  await conn.query('DELETE FROM warehouses WHERE id = ?', ['wh_qa_legacy_a']);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?, ?)', [users.aAdmin.id, users.aStaff.id, users.bAdmin.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?, ?)', [users.aAdmin.id, users.aStaff.id, users.bAdmin.id]);
  await conn.query('DELETE FROM companies WHERE id = ?', [companyB]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
