/**
 * Document numbering configuration: API + RBAC + audit.
 * Run: node tests/integration/sequences-admin.mjs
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

const admin = { id: 'usr_qa_seq_admin', email: 'qa-seq-admin@localhost', pw: crypto.randomUUID() };
const staff = { id: 'usr_qa_seq_staff', email: 'qa-seq-staff@localhost', pw: crypto.randomUUID() };
const seqId = 'seq_qa_settings_test';

async function mkUser(u, permissions) {
  await conn.query('DELETE FROM users WHERE id = ?', [u.id]);
  await conn.query('DELETE FROM company_memberships WHERE userId = ?', [u.id]);
  await conn.query(
    `INSERT INTO users (id, companyId, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, 'company_medhavya', ?, ?, ?, 'STAFF', 'ACTIVE', ?, 0, NOW(), NOW())`,
    [u.id, `QA ${u.id}`, u.email, await bcrypt.hash(u.pw, 10), JSON.stringify(permissions)]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
     VALUES (?, 'company_medhavya', ?, 'STAFF', '{}', 'ACTIVE')`,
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
  await conn.query('DELETE FROM document_sequences WHERE id = ?', [seqId]);
  await conn.query(
    `INSERT INTO document_sequences (id, companyId, docType, fiscalYear, prefix, nextNumber, width)
     VALUES (?, 'company_medhavya', 'QAT', '2099-2100', 'QAT-', 7, 5)`,
    [seqId]
  );
  await mkUser(admin, { settings: { view: true, edit: true } });
  await mkUser(staff, {});

  const A = call(await login(admin));
  const S = call(await login(staff));

  const list = await A('GET', '/api/admin/sequences');
  const fixture = (list.data ?? []).find((s) => s.id === seqId);
  check('admin lists sequences (fixture visible)', list.status === 200 && !!fixture, list.status);
  check('sequence preview values', fixture?.nextNumber === 7 && fixture?.prefix === 'QAT-', fixture);

  const staffList = await S('GET', '/api/admin/sequences');
  check('staff without settings.view denied (403)', staffList.status === 403, staffList.status);

  const update = await A('PUT', `/api/admin/sequences/${seqId}`, { prefix: 'QAX-', width: 6 });
  check('admin updates prefix/width', update.status === 200 && update.data?.prefix === 'QAX-' && update.data?.width === 6, update);

  const [audit] = await conn.query(
    "SELECT COUNT(*) AS cnt FROM audit_logs WHERE entityType = 'document_sequence' AND entityId = ?",
    [seqId]
  );
  check('change is audited', Number(audit[0].cnt) >= 1, audit[0]);

  const badPrefix = await A('PUT', `/api/admin/sequences/${seqId}`, { prefix: 'bad prefix!' });
  check('invalid prefix rejected (400)', badPrefix.status === 400, badPrefix.status);

  const editNumber = await A('PUT', `/api/admin/sequences/${seqId}`, { nextNumber: 1 });
  check('editing next number rejected (400)', editNumber.status === 400, editNumber.status);

  const staffUpdate = await S('PUT', `/api/admin/sequences/${seqId}`, { prefix: 'HACK-' });
  check('staff cannot update sequence (403)', staffUpdate.status === 403, staffUpdate.status);

  const page = await fetch(base + '/admin/sequences', { headers: { cookie: await login(admin) }, redirect: 'manual' });
  check('numbering page renders for admin (200)', page.status === 200, page.status);
} finally {
  await conn.query('DELETE FROM document_sequences WHERE id = ?', [seqId]);
  await conn.query("DELETE FROM audit_logs WHERE entityType = 'document_sequence' AND entityId = ?", [seqId]);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [admin.id, staff.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [admin.id, staff.id]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
