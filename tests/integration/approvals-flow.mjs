/**
 * Approval Management flow over HTTP:
 * maker creates + submits MREQ → appears in /api/approvals →
 * self-approval blocked → checker approves via /api/approvals/[id] →
 * MREQ becomes APPROVED.
 *
 * Run: node tests/integration/approvals-flow.mjs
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

const maker = { id: 'usr_qa_apv_maker', email: 'qa-apv-maker@localhost', pw: crypto.randomUUID() };
const checker = { id: 'usr_qa_apv_checker', email: 'qa-apv-checker@localhost', pw: crypto.randomUUID() };
const productId = `prod_qa_apv_${Date.now()}`;

async function mkUser(u) {
  await conn.query('DELETE FROM users WHERE id = ?', [u.id]);
  await conn.query('DELETE FROM company_memberships WHERE userId = ?', [u.id]);
  await conn.query(
    `INSERT INTO users (id, companyId, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, 'company_medhavya', ?, ?, ?, 'ADMIN', 'ACTIVE', ?, 0, NOW(), NOW())`,
    [u.id, `QA ${u.id}`, u.email, await bcrypt.hash(u.pw, 10), JSON.stringify({ approvals: { view: true, approve: true }, mreq: { view: true, add: true, edit: true } })]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
     VALUES (?, 'company_medhavya', ?, 'ADMIN', '{}', 'ACTIVE')`,
    [`mem_${u.id}`, u.id]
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
  const now = new Date().toISOString();
  await conn.query('DELETE FROM products WHERE id = ?', [productId]);
  await conn.query(
    `INSERT INTO products (id, companyId, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'company_medhavya', 'QA Approval Product', ?, '', 'PCS', 0, 0, ?, ?)`,
    [productId, `QAAPV-${productId.slice(-8)}`, now, now]
  );
  await mkUser(maker);
  await mkUser(checker);

  const M = call(await login(maker));
  const C = call(await login(checker));

  const created = await M('POST', '/api/mreq', { projectSite: 'QA Approval', items: [{ productId, requestedQty: 2 }] });
  check('maker creates MREQ', created.status === 201, created);
  const mreqId = created.data?.id;

  check('maker submits MREQ', (await M('POST', `/api/mreq/${mreqId}`, { action: 'submit' })).status === 200);

  const inbox = await C('GET', '/api/approvals?status=PENDING');
  const pending = (inbox.data?.rows ?? []).find((r) => r.docId === mreqId);
  check('checker sees pending approval in inbox', inbox.status === 200 && !!pending, inbox.data?.total);

  const selfApprove = await M('POST', `/api/approvals/${pending?.id}`, { decision: 'APPROVED' });
  check('maker cannot approve own request via approvals API (403)', selfApprove.status === 403, selfApprove);

  const approve = await C('POST', `/api/approvals/${pending?.id}`, { decision: 'APPROVED', comment: 'QA ok' });
  check('checker approves via approvals API', approve.status === 200 && approve.data?.status === 'APPROVED', approve);

  const [mreqAfter] = await conn.query('SELECT status FROM mreq_requests WHERE id = ?', [mreqId]);
  check('MREQ status becomes APPROVED', mreqAfter[0]?.status === 'APPROVED', mreqAfter[0]);

  const double = await C('POST', `/api/approvals/${pending?.id}`, { decision: 'APPROVED' });
  check('double decision rejected (409)', double.status === 409, double);
} finally {
  await conn.query("DELETE FROM approval_steps WHERE requestId IN (SELECT id FROM approval_requests WHERE docType = 'MREQ')");
  await conn.query("DELETE FROM approval_requests WHERE docType = 'MREQ'");
  await conn.query('DELETE FROM mreq_items WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM mreq_requests WHERE requestorId IN (?, ?)', [maker.id, checker.id]);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [maker.id, checker.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [maker.id, checker.id]);
  await conn.query('DELETE FROM products WHERE id = ?', [productId]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
