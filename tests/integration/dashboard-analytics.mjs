/**
 * Dashboard company-isolation + analytics registers.
 * Run (app must be running on :3000): node tests/integration/dashboard-analytics.mjs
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
const userA = { id: `usr_qa_dash_a_${stamp}`, email: `qa-dash-a-${stamp}@localhost`, pw: crypto.randomUUID() };
const userB = { id: `usr_qa_dash_b_${stamp}`, email: `qa-dash-b-${stamp}@localhost`, pw: crypto.randomUUID() };
const companyB = `company_qa_dash_b_${stamp}`;

async function mkUser(u, companyId) {
  await conn.query(
    `INSERT INTO users (id, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, 'ADMIN', 'ACTIVE', '{}', 0, NOW(), NOW())`,
    [u.id, `QA ${u.id}`, u.email, await bcrypt.hash(u.pw, 10)]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
     VALUES (?, ?, ?, 'ADMIN', '{}', 'ACTIVE')`,
    [`mem_${u.id}`, companyId, u.id]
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

try {
  await conn.query(`INSERT INTO companies (id, code, name) VALUES (?, ?, 'QA Dash B') ON DUPLICATE KEY UPDATE name = VALUES(name)`, [companyB, `QA-DASH-${stamp}`]);
  await mkUser(userA, 'company_medhavya');
  await mkUser(userB, companyB);
  const cookiesA = await login(userA);
  const cookiesB = await login(userB);
  const get = (cookies, url) => fetch(base + url, { headers: { cookie: cookies } });

  const dashA = await (await get(cookiesA, '/api/dashboard')).json();
  const dashB = await (await get(cookiesB, '/api/dashboard')).json();

  check('Dashboard A has ERP stats block', dashA.erp !== undefined);
  check('Dashboard A sees historical DMR lines (1889)', Number(dashA.erp?.dmr?.lines) === 1889, dashA.erp?.dmr?.lines);
  check('Dashboard B (empty company) sees zero stock', Number(dashB.stats?.totalStock) === 0, dashB.stats?.totalStock);
  check('Dashboard B sees zero DMR lines (isolation)', Number(dashB.erp?.dmr?.lines) === 0, dashB.erp?.dmr?.lines);
  check('Dashboard B has no products (isolation)', (dashB.products ?? []).length === 0, (dashB.products ?? []).length);

  for (const kind of ['purchase', 'dmr', 'valuation', 'supplier', 'gst-freight', 'project', 'contractor']) {
    const res = await get(cookiesA, `/api/analytics/${kind}`);
    const data = await res.json();
    check(`Analytics "${kind}" responds with rows array`, res.status === 200 && Array.isArray(data.rows), res.status);
  }
  const dmrB = await (await get(cookiesB, '/api/analytics/dmr')).json();
  check('Analytics DMR for company B is empty (isolation)', (dmrB.rows ?? []).length === 0, (dmrB.rows ?? []).length);

  const anon = await fetch(base + '/api/analytics/dmr');
  check('Analytics requires authentication (401)', anon.status === 401, anon.status);
} finally {
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [userA.id, userB.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [userA.id, userB.id]);
  await conn.query('DELETE FROM companies WHERE id = ?', [companyB]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
