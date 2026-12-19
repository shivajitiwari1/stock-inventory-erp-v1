/**
 * MRN receipt attachments: upload validation, dedupe, ownership, download.
 * Run: node tests/integration/mrn-attachments.mjs
 */
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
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
const grnId = `grn_qa_mrn_${stamp}`;
const userA = { id: `usr_qa_mrn_a_${stamp}`, email: `qa-mrn-a-${stamp}@localhost`, pw: crypto.randomUUID() };
const userB = { id: `usr_qa_mrn_b_${stamp}`, email: `qa-mrn-b-${stamp}@localhost`, pw: crypto.randomUUID(), company: 'company_qa_mrn_b' };

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(64)]);
const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(64)]);
const fakePng = Buffer.from('not really an image');

async function mkUser(u, company, perms) {
  await conn.query(
    `INSERT INTO users (id, companyId, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, 'STAFF', 'ACTIVE', ?, 0, NOW(), NOW())`,
    [u.id, company, `QA ${u.id}`, u.email, await bcrypt.hash(u.pw, 10), JSON.stringify(perms)]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
     VALUES (?, ?, ?, 'STAFF', '{}', 'ACTIVE')`,
    [`mem_${u.id}`, company, u.id]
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

async function upload(cookies, buffer, filename, mime, category = 'ORIGINAL_MRN') {
  const fd = new FormData();
  fd.append('file', new Blob([buffer], { type: mime }), filename);
  fd.append('category', category);
  const res = await fetch(base + `/api/grn/${grnId}/attachments`, {
    method: 'POST', headers: { cookie: cookies, Origin: base }, body: fd,
  });
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  return { status: res.status, data };
}

try {
  await conn.query(`INSERT INTO companies (id, code, name) VALUES ('company_qa_mrn_b', 'QA-MRN-B', 'QA MRN B') ON DUPLICATE KEY UPDATE name = VALUES(name)`);
  await conn.query(
    `INSERT INTO grn_receipts (id, companyId, docNo, mrnNo, warehouseId, supplierName, status, createdBy, createdAt, updatedAt)
     VALUES (?, 'company_medhavya', ?, ?, 'wh_main', 'QA Supplier', 'DRAFT', 'qa', NOW(), NOW())`,
    [grnId, `GRN-QA-${stamp}`, `MRN-QA-${stamp}`]
  );
  await mkUser(userA, 'company_medhavya', { grn: { view: true, add: true, edit: true, approve: true } });
  await mkUser(userB, userB.company, { grn: { view: true, add: true, edit: true, approve: true } });

  const cookiesA = await login(userA);
  const cookiesB = await login(userB);

  const up1 = await upload(cookiesA, png, 'receipt.png', 'image/png');
  check('PNG upload accepted (201)', up1.status === 201 && !!up1.data?.url, up1);

  const dup = await upload(cookiesA, png, 'receipt-copy.png', 'image/png');
  check('duplicate attachment rejected (409)', dup.status === 409, dup.status);

  const badExt = await upload(cookiesA, png, 'malware.exe', 'application/octet-stream');
  check('disallowed extension rejected (400)', badExt.status === 400, badExt.status);

  const fake = await upload(cookiesA, fakePng, 'fake.png', 'image/png');
  check('wrong content signature rejected (400)', fake.status === 400, fake.status);

  const up2 = await upload(cookiesA, pdf, 'invoice.pdf', 'application/pdf', 'SUPPLIER_INVOICE');
  check('PDF upload accepted (201)', up2.status === 201, up2.status);

  const listA = await fetch(base + `/api/grn/${grnId}/attachments`, { headers: { cookie: cookiesA } });
  const listAData = await listA.json();
  check('company A lists 2 attachments', listA.status === 200 && listAData.length === 2, listAData.length);

  const listB = await fetch(base + `/api/grn/${grnId}/attachments`, { headers: { cookie: cookiesB } });
  check('company B cannot list attachments (404)', listB.status === 404, listB.status);

  const upB = await upload(cookiesB, Buffer.concat([Buffer.from([0x25, 0x50, 0x44, 0x46]), randomBytes(16)]), 'b.pdf', 'application/pdf');
  check('company B cannot upload to company A receipt (404)', upB.status === 404, upB.status);

  const downloadA = await fetch(base + up1.data.url, { headers: { cookie: cookiesA } });
  check('owner downloads attachment (200, image/png)', downloadA.status === 200 && downloadA.headers.get('content-type') === 'image/png', downloadA.status);

  const downloadB = await fetch(base + up1.data.url, { headers: { cookie: cookiesB } });
  check('company B cannot download company A attachment (404)', downloadB.status === 404, downloadB.status);

  const mrnPage = await fetch(base + `/grn/${grnId}/mrn`, { headers: { cookie: cookiesA }, redirect: 'manual' });
  check('MRN print page renders (200)', mrnPage.status === 200, mrnPage.status);
} finally {
  await conn.query('DELETE FROM receipt_attachments WHERE grnId = ?', [grnId]);
  await conn.query('DELETE FROM grn_receipts WHERE id = ?', [grnId]);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [userA.id, userB.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [userA.id, userB.id]);
  await conn.query("DELETE FROM companies WHERE id = 'company_qa_mrn_b'");
  await conn.query("DELETE FROM document_sequences WHERE docType = 'MRN' AND nextNumber <= 2");
  await conn.end();
  const dir = path.join('storage', 'mrn', grnId);
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
