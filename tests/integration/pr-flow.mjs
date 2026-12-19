/**
 * Purchase Requisition flow: create → submit → maker/checker → isolation.
 * Run: node tests/integration/pr-flow.mjs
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

const mk = (role, perms, company = 'company_medhavya') => ({ id: `usr_qa_pr_${role}_${Date.now()}`, email: `qa-pr-${role}-${Date.now()}@localhost`, pw: crypto.randomUUID(), role, perms, company });
const maker = mk('maker', { pr: { view: true, add: true, edit: true } });
const checker = mk('checker', { pr: { view: true, approve: true }, approvals: { view: true, approve: true } });
const staff = mk('staff', {});
const bAdmin = mk('badmin', { pr: { view: true } }, 'company_qa_pr_b');
const all = [maker, checker, staff, bAdmin];
const productId = `prod_qa_pr_${Date.now()}`;

async function mkUser(u) {
  // Checker needs ADMIN role to satisfy the approval step's required role.
  const dbRole = u.role === 'checker' ? 'ADMIN' : 'STAFF';
  await conn.query(
    `INSERT INTO users (id, companyId, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, 0, NOW(), NOW())`,
    [u.id, u.company, `QA ${u.role}`, u.email, await bcrypt.hash(u.pw, 10), dbRole, JSON.stringify(u.perms)]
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
  await conn.query(`INSERT INTO companies (id, code, name) VALUES ('company_qa_pr_b', 'QA-PR-B', 'QA PR B') ON DUPLICATE KEY UPDATE name = VALUES(name)`);
  await conn.query(
    `INSERT INTO products (id, companyId, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'company_medhavya', 'QA PR Product', ?, '', 'PCS', 0, 0, NOW(), NOW())`,
    [productId, `QAPR-${productId.slice(-8)}`]
  );
  for (const u of all) await mkUser(u);

  const M = call(await login(maker));
  const C = call(await login(checker));
  const S = call(await login(staff));
  const B = call(await login(bAdmin));

  const created = await M('POST', '/api/pr', { projectSite: 'QA PR Site', items: [{ productId, requestedQty: 5, estimatedRate: 10 }] });
  check('PR created as draft', created.status === 201 && !!created.data?.id, created);
  const prId = created.data?.id;

  check('PR submit', (await M('POST', `/api/pr/${prId}`, { action: 'submit' })).data?.status === 'SUBMITTED');
  check('maker self-approval blocked (403)', (await M('POST', `/api/pr/${prId}`, { action: 'approve' })).status === 403);
  check('checker approves', (await C('POST', `/api/pr/${prId}`, { action: 'approve' })).data?.status === 'APPROVED');
  check('double approval blocked (409)', (await C('POST', `/api/pr/${prId}`, { action: 'approve' })).status === 409);

  const [prStatus] = await conn.query('SELECT status FROM purchase_requisitions WHERE id = ?', [prId]);
  check('PR persisted as APPROVED', prStatus[0]?.status === 'APPROVED', prStatus[0]);

  check('staff without pr.view denied (403)', (await S('GET', '/api/pr')).status === 403);
  check('company B cannot read company A PR (404)', (await B('GET', `/api/pr/${prId}`)).status === 404);
  const bList = await B('GET', '/api/pr');
  check('company B list excludes company A PR', !(bList.data?.rows ?? []).some((r) => r.id === prId));

  const page = await fetch(base + '/pr', { headers: { cookie: await login(maker) }, redirect: 'manual' });
  check('PR page renders (200)', page.status === 200, page.status);
} finally {
  await conn.query("DELETE FROM approval_steps WHERE requestId IN (SELECT id FROM approval_requests WHERE docType = 'PR')");
  await conn.query("DELETE FROM approval_requests WHERE docType = 'PR'");
  await conn.query('DELETE FROM purchase_requisition_items WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM purchase_requisitions WHERE requestedBy IN (' + all.map(() => '?').join(',') + ')', all.map((u) => u.id));
  await conn.query('DELETE FROM company_memberships WHERE userId IN (' + all.map(() => '?').join(',') + ')', all.map((u) => u.id));
  await conn.query('DELETE FROM users WHERE id IN (' + all.map(() => '?').join(',') + ')', all.map((u) => u.id));
  await conn.query('DELETE FROM products WHERE id = ?', [productId]);
  await conn.query("DELETE FROM companies WHERE id = 'company_qa_pr_b'");
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
