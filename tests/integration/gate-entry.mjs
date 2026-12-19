/**
 * Gate Entry module: create → list → detail → exit, RBAC, company isolation.
 * Run: node tests/integration/gate-entry.mjs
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

const stamp = Date.now();
const aUser = { id: `usr_qa_ge_a_${stamp}`, email: `qa-ge-a-${stamp}@localhost`, pw: crypto.randomUUID(), company: 'company_medhavya', perms: { 'gate-entry': { view: true, add: true, edit: true } } };
const bUser = { id: `usr_qa_ge_b_${stamp}`, email: `qa-ge-b-${stamp}@localhost`, pw: crypto.randomUUID(), company: 'company_qa_ge_b', perms: { 'gate-entry': { view: true, add: true, edit: true } } };
const sUser = { id: `usr_qa_ge_s_${stamp}`, email: `qa-ge-s-${stamp}@localhost`, pw: crypto.randomUUID(), company: 'company_medhavya', perms: {} };

async function mkUser(u) {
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

let gateId = null;
try {
  await conn.query(`INSERT INTO companies (id, code, name) VALUES ('company_qa_ge_b', 'QA-GE-B', 'QA Gate B') ON DUPLICATE KEY UPDATE name = VALUES(name)`);
  for (const u of [aUser, bUser, sUser]) await mkUser(u);

  const A = call(await login(aUser));
  const B = call(await login(bUser));
  const S = call(await login(sUser));

  const created = await A('POST', '/api/gate-entries', {
    vehicleNo: 'QA-1234', challanNo: 'QA-CH-1', materialSummary: 'QA test material',
  });
  gateId = created.data?.id;
  check('gate entry created with generated number', created.status === 201 && /^GE-\d+/.test(created.data?.docNo ?? ''), created);

  const list = await A('GET', '/api/gate-entries');
  check('list contains the entry', (list.data?.rows ?? []).some((r) => r.id === gateId));

  const detail = await A('GET', `/api/gate-entries/${gateId}`);
  check('detail readable', detail.status === 200 && detail.data?.vehicleNo === 'QA-1234');

  const exit = await A('POST', `/api/gate-entries/${gateId}`, { action: 'exit' });
  check('exit recorded', exit.status === 200 && exit.data?.status === 'EXITED', exit);
  const exitAgain = await A('POST', `/api/gate-entries/${gateId}`, { action: 'exit' });
  check('second exit blocked (409)', exitAgain.status === 409, exitAgain.status);

  check('company B cannot read company A gate entry (404)', (await B('GET', `/api/gate-entries/${gateId}`)).status === 404);
  const bList = await B('GET', '/api/gate-entries');
  check('company B list excludes company A entry', !(bList.data?.rows ?? []).some((r) => r.id === gateId));

  check('staff without permission denied (403)', (await S('GET', '/api/gate-entries')).status === 403);

  const page = await fetch(base + '/gate-entry', { headers: { cookie: await login(aUser) }, redirect: 'manual' });
  check('gate entry page renders (200)', page.status === 200, page.status);
} finally {
  if (gateId) await conn.query('DELETE FROM gate_entries WHERE id = ?', [gateId]);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?, ?)', [aUser.id, bUser.id, sUser.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?, ?)', [aUser.id, bUser.id, sUser.id]);
  await conn.query("DELETE FROM companies WHERE id = 'company_qa_ge_b'");
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
