/**
 * Master data (categories/UOM): CRUD, duplicate prevention, RBAC, isolation.
 * Run: node tests/integration/masters.mjs
 */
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

const users = {
  aAdmin: { id: 'usr_qa_mst_a', email: 'qa-mst-a@localhost', pw: crypto.randomUUID(), company: 'company_medhavya', perms: { settings: { view: true, add: true, edit: true, delete: true } } },
  bAdmin: { id: 'usr_qa_mst_b', email: 'qa-mst-b@localhost', pw: crypto.randomUUID(), company: 'company_qa_mst_b', perms: { settings: { view: true, add: true, edit: true, delete: true } } },
  staff: { id: 'usr_qa_mst_s', email: 'qa-mst-s@localhost', pw: crypto.randomUUID(), company: 'company_medhavya', perms: {} },
};

async function mkUser(u) {
  await conn.query('DELETE FROM users WHERE id = ?', [u.id]);
  await conn.query('DELETE FROM company_memberships WHERE userId = ?', [u.id]);
  await conn.query(
    `INSERT INTO users (id, companyId, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, 'STAFF', 'ACTIVE', ?, 0, NOW(), NOW())`,
    [u.id, u.company, `QA ${u.id}`, u.email, await bcrypt.hash(u.pw, 10), JSON.stringify(u.perms)]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
     VALUES (?, ?, ?, 'STAFF', '{}', 'ACTIVE')`,
    [`mem_${u.id}`, u.company, u.id]
  );
}

async function login(u) {
  const res = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ email: u.email, password: u.pw }),
  });
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
}

const call = (cookies) => async (method, url, body) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', cookie: cookies, Origin: base },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-json */ }
  return { status: res.status, data };
};

try {
  await conn.query(`INSERT INTO companies (id, code, name) VALUES (?, 'QA-MST-B', 'QA Masters B') ON DUPLICATE KEY UPDATE name = VALUES(name)`, ['company_qa_mst_b']);
  for (const u of Object.values(users)) await mkUser(u);

  const A = call(await login(users.aAdmin));
  const B = call(await login(users.bAdmin));
  const S = call(await login(users.staff));

  const cat = await A('POST', '/api/masters/categories', { name: 'QA Category' });
  check('create category (201)', cat.status === 201 && !!cat.data?.id, cat);
  const catId = cat.data?.id;

  const dupCat = await A('POST', '/api/masters/categories', { name: 'QA Category' });
  check('duplicate category rejected (409)', dupCat.status === 409, dupCat.status);

  const uom = await A('POST', '/api/masters/uoms', { code: 'qau', name: 'QA Unit', conversion: 2 });
  check('create UOM (201, code uppercased)', uom.status === 201 && uom.data?.code === 'QAU', uom.data);
  const uomId = uom.data?.id;

  const dupUom = await A('POST', '/api/masters/uoms', { code: 'QAU', name: 'Other' });
  check('duplicate UOM code rejected (409)', dupUom.status === 409, dupUom.status);

  const listB = await B('GET', '/api/masters/categories');
  check('company B list is empty (isolation)', listB.status === 200 && (listB.data ?? []).length === 0, listB.data?.length);
  const crossUpdate = await B('PUT', `/api/masters/categories/${catId}`, { name: 'hacked' });
  check('company B cannot update company A category (404)', crossUpdate.status === 404, crossUpdate.status);

  const staffList = await S('GET', '/api/masters/categories');
  check('staff without settings.view denied (403)', staffList.status === 403, staffList.status);

  const upd = await A('PUT', `/api/masters/categories/${catId}`, { name: 'QA Category Renamed' });
  check('update category name', upd.status === 200 && upd.data?.name === 'QA Category Renamed', upd.data?.name);

  const archived = await A('DELETE', `/api/masters/categories/${catId}`);
  check('archive returns ok', archived.status === 200);
  const [archRow] = await conn.query('SELECT status FROM categories WHERE id = ?', [catId]);
  check('archived row is INACTIVE (soft archive, not deleted)', archRow[0]?.status === 'INACTIVE', archRow[0]);

  const page = await fetch(base + '/admin/masters', { headers: { cookie: await login(users.aAdmin) }, redirect: 'manual' });
  check('masters page renders for admin (200)', page.status === 200, page.status);

  await conn.query('DELETE FROM uoms WHERE id = ?', [uomId]);
} finally {
  await conn.query("DELETE FROM categories WHERE name LIKE 'QA Category%'");
  await conn.query("DELETE FROM uoms WHERE code = 'QAU'");
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?, ?)', [users.aAdmin.id, users.bAdmin.id, users.staff.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?, ?)', [users.aAdmin.id, users.bAdmin.id, users.staff.id]);
  await conn.query('DELETE FROM companies WHERE id = ?', ['company_qa_mst_b']);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
