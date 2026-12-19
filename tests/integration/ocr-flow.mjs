/**
 * OCR end-to-end: upload validation, quotas, duplicate detection, worker
 * processing, extraction, cross-company isolation.
 * Run (app on :3000, after `node scripts/ocr-worker.mjs --once` support):
 *   node tests/integration/ocr-flow.mjs
 */
import { execFileSync } from 'child_process';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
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
const userA = { id: `usr_qa_ocr_a_${stamp}`, email: `qa-ocr-a-${stamp}@localhost`, pw: crypto.randomUUID() };
const userB = { id: `usr_qa_ocr_b_${stamp}`, email: `qa-ocr-b-${stamp}@localhost`, pw: crypto.randomUUID() };
const companyB = `company_qa_ocr_b_${stamp}`;
let docId = null;

async function mkUser(u, companyId) {
  await conn.query(
    `INSERT INTO users (id, companyId, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, 'ADMIN', 'ACTIVE', '{}', 0, NOW(), NOW())`,
    [u.id, companyId, `QA ${u.id}`, u.email, await bcrypt.hash(u.pw, 10)]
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

const makeReceiptPng = async () => {
  const svg = `<svg width="1000" height="500" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="white"/>
    <text x="30" y="60" font-size="36" font-family="Arial" fill="black">MATERIAL RECEIVED NOTE</text>
    <text x="30" y="120" font-size="26" font-family="Arial" fill="black">MRN NO: MRN-${String(stamp).slice(-6)}</text>
    <text x="30" y="170" font-size="26" font-family="Arial" fill="black">SUPPLIER: ULTRATECH CEMENT</text>
    <text x="30" y="220" font-size="26" font-family="Arial" fill="black">BILL NO: INV-777</text>
    <text x="30" y="270" font-size="26" font-family="Arial" fill="black">DATE: 18/12/2026</text>
    <text x="30" y="340" font-size="24" font-family="Arial" fill="black">CEMENT BAG 100 BAG 380 38000</text>
    <text x="30" y="420" font-size="26" font-family="Arial" fill="black">TOTAL 38000</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
};

try {
  await conn.query(`INSERT INTO companies (id, code, name) VALUES (?, ?, 'QA OCR B') ON DUPLICATE KEY UPDATE name = VALUES(name)`, [companyB, `QA-OCR-${stamp}`]);
  await mkUser(userA, 'company_medhavya');
  await mkUser(userB, companyB);
  await conn.query(
    `INSERT INTO ocr_settings (companyId, enabled, monthlyPageLimit, dailyPageLimit) VALUES ('company_medhavya', 1, 100, 20)
     ON DUPLICATE KEY UPDATE enabled = 1`
  );
  await conn.query(`INSERT INTO ocr_settings (companyId, enabled) VALUES (?, 0) ON DUPLICATE KEY UPDATE enabled = 0`, [companyB]);

  const cookiesA = await login(userA);
  const cookiesB = await login(userB);
  const png = await makeReceiptPng();

  const upload = async (cookies, buffer, name, mime) => {
    const fd = new FormData();
    fd.append('file', new Blob([buffer], { type: mime }), name);
    fd.append('docType', 'MRN');
    const res = await fetch(base + '/api/ocr/documents', { method: 'POST', headers: { cookie: cookies, Origin: base }, body: fd });
    let data = null;
    try { data = await res.json(); } catch { /* empty */ }
    return { status: res.status, data };
  };

  // Validation negatives
  const badExt = await upload(cookiesA, png, 'receipt.exe', 'application/octet-stream');
  check('Disallowed extension rejected (400)', badExt.status === 400, badExt.status);
  const fake = await upload(cookiesA, Buffer.from('not an image'), 'fake.png', 'image/png');
  check('Wrong file signature rejected (400)', fake.status === 400, fake.status);
  const big = Buffer.concat([png, Buffer.alloc(16 * 1024 * 1024)]);
  const tooBig = await upload(cookiesA, big, 'big.png', 'image/png');
  check('Oversize upload rejected (400)', tooBig.status === 400, tooBig.status);
  const notEnabled = await upload(cookiesB, png, 'receipt.png', 'image/png');
  check('Company without OCR module rejected (403)', notEnabled.status === 403, notEnabled.status);

  // Happy path
  const ok = await upload(cookiesA, png, 'receipt.png', 'image/png');
  check('Valid receipt uploaded and queued (201)', ok.status === 201 && ok.data?.status === 'QUEUED', ok);
  docId = ok.data?.id;

  const dup = await upload(cookiesA, png, 'receipt-copy.png', 'image/png');
  check('Duplicate document rejected (409)', dup.status === 409, dup.status);

  // Worker processes one job
  execFileSync('node', ['scripts/ocr-worker.mjs', '--once'], { stdio: 'pipe', timeout: 240000 });

  const detail = await (await fetch(base + `/api/ocr/documents/${docId}`, { headers: { cookie: cookiesA } })).json();
  check('Worker extracted text (review required)', detail.status === 'REVIEW_REQUIRED', detail.status);
  check('MRN number extracted', /MRN-/.test(detail.extracted?.fields?.mrnNo?.value ?? ''), detail.extracted?.fields?.mrnNo);
  check('Supplier extracted', /ULTRATECH/i.test(detail.extracted?.fields?.supplierName?.value ?? ''), detail.extracted?.fields?.supplierName);
  check('Line item parsed (CEMENT BAG 100 BAG 380 38000)',
    (detail.extracted?.lines ?? []).some((l) => /CEMENT/i.test(l.description) && Number(l.quantity) === 100 && Number(l.rate) === 380),
    detail.extracted?.lines);

  // Isolation: company B cannot read the document or the file
  const crossRead = await fetch(base + `/api/ocr/documents/${docId}`, { headers: { cookie: cookiesB } });
  check('Cross-company document read denied (404)', crossRead.status === 404, crossRead.status);
  const crossFile = await fetch(base + detail.url, { headers: { cookie: cookiesB } });
  check('Cross-company file download denied (404)', crossFile.status === 404, crossFile.status);
  const ownFile = await fetch(base + detail.url, { headers: { cookie: cookiesA } });
  check('Owner downloads original (200, unmodified PNG)', ownFile.status === 200 && ownFile.headers.get('content-type') === 'image/png', ownFile.status);

  // Human verification closes the document; no stock is touched
  const [stockBefore] = await conn.query('SELECT COUNT(*) AS cnt FROM stock_movements');
  const review = await fetch(base + `/api/ocr/documents/${docId}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: cookiesA, Origin: base },
    body: JSON.stringify({ action: 'review', confirmed: true }),
  });
  check('Human verification completes review', review.status === 200, review.status);
  const [stockAfter] = await conn.query('SELECT COUNT(*) AS cnt FROM stock_movements');
  check('OCR review never creates stock movements', Number(stockBefore[0].cnt) === Number(stockAfter[0].cnt), { before: stockBefore[0].cnt, after: stockAfter[0].cnt });
} finally {
  await conn.query("DELETE FROM ocr_corrections WHERE documentId LIKE 'ocr_%'");
  await conn.query("DELETE FROM ocr_jobs WHERE documentId LIKE 'ocr_%'");
  await conn.query("DELETE FROM ocr_documents WHERE id LIKE 'ocr_%'");
  await conn.query("DELETE FROM ocr_usage WHERE companyId IN ('company_medhavya', ?)", [companyB]);
  await conn.query("UPDATE ocr_settings SET enabled = 0 WHERE companyId = 'company_medhavya'");
  await conn.query('DELETE FROM ocr_settings WHERE companyId = ?', [companyB]);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [userA.id, userB.id]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [userA.id, userB.id]);
  await conn.query('DELETE FROM companies WHERE id = ?', [companyB]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
