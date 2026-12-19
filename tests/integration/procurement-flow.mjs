/**
 * End-to-end procurement flow over HTTP against the running app:
 * MREQ → submit → approve (maker/checker) → PO → submit → approve → issue
 * → GRN → post → stock/ledger/counters verified → double post blocked.
 *
 * Run (app must be running on :3000):
 *   node tests/integration/procurement-flow.mjs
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

const makerId = 'usr_qa_maker';
const checkerId = 'usr_qa_checker';
const makerPw = crypto.randomUUID();
const checkerPw = crypto.randomUUID();
const productId = `prod_qa_flow_${Date.now()}`;
const supplierId = `sup_qa_flow_${Date.now()}`;

async function mkUser(id, email, pw) {
  await conn.query('DELETE FROM users WHERE id = ?', [id]);
  await conn.query('DELETE FROM company_memberships WHERE userId = ?', [id]);
  await conn.query(
    `INSERT INTO users (id, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, 'ADMIN', 'ACTIVE', '{}', 0, NOW(), NOW())`,
    [id, `QA ${id}`, email, await bcrypt.hash(pw, 10)]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
     VALUES (?, 'company_medhavya', ?, 'ADMIN', '{}', 'ACTIVE')`,
    [`mem_${id}`, id]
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

const api = (cookies) => async (method, url, body) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', cookie: cookies, Origin: base },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data };
};

try {
  const now = new Date().toISOString();
  await conn.query(
    `INSERT INTO products (id, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'QA Flow Product', ?, '', 'PCS', 0, 0, ?, ?)`,
    [productId, `QAFLOW-${productId.slice(-8)}`, now, now]
  );
  await conn.query(
    `INSERT INTO suppliers (id, name, status, createdAt) VALUES (?, 'QA Flow Supplier', 'ACTIVE', ?)`,
    [supplierId, now]
  );
  await mkUser(makerId, 'qa-maker@localhost', makerPw);
  await mkUser(checkerId, 'qa-checker@localhost', checkerPw);

  const maker = await login('qa-maker@localhost', makerPw);
  const checker = await login('qa-checker@localhost', checkerPw);
  check('maker login', maker.status === 200);
  check('checker login', checker.status === 200);
  const m = api(maker.cookies);
  const c = api(checker.cookies);

  // ── MREQ ──
  const mreqCreate = await m('POST', '/api/mreq', {
    projectSite: 'QA Site', items: [{ productId, requestedQty: 10 }],
  });
  check('MREQ create draft', mreqCreate.status === 201 && !!mreqCreate.data?.id, mreqCreate);
  const mreqId = mreqCreate.data?.id;

  const mreqSubmit = await m('POST', `/api/mreq/${mreqId}`, { action: 'submit' });
  check('MREQ submit', mreqSubmit.status === 200 && mreqSubmit.data?.status === 'SUBMITTED', mreqSubmit);

  const selfApprove = await m('POST', `/api/mreq/${mreqId}`, { action: 'approve' });
  check('MREQ self-approval blocked (403)', selfApprove.status === 403, selfApprove);

  const mreqApprove = await c('POST', `/api/mreq/${mreqId}`, { action: 'approve' });
  check('MREQ approved by checker', mreqApprove.status === 200 && mreqApprove.data?.status === 'APPROVED', mreqApprove);

  const mreqDouble = await c('POST', `/api/mreq/${mreqId}`, { action: 'approve' });
  check('MREQ double approval blocked', mreqDouble.status === 409, mreqDouble);

  // ── PO ──
  const poCreate = await m('POST', '/api/po', {
    supplierId, warehouseId: 'wh_main',
    items: [{ productId, orderedQty: 100, rate: 25, taxPercent: 18 }],
  });
  check('PO create draft', poCreate.status === 201 && !!poCreate.data?.id, poCreate);
  const poId = poCreate.data?.id;

  check('PO submit', (await m('POST', `/api/po/${poId}`, { action: 'submit' })).status === 200);
  check('PO approve', (await c('POST', `/api/po/${poId}`, { action: 'approve' })).data?.status === 'APPROVED');
  check('PO issue', (await c('POST', `/api/po/${poId}`, { action: 'issue' })).data?.status === 'ISSUED');

  const poDetail = await m('GET', `/api/po/${poId}`);
  const poItem = poDetail.data?.items?.[0];
  check('PO detail exposes line', !!poItem?.id, poDetail.status);

  // ── GRN ──
  const grnCreate = await m('POST', '/api/grn', {
    poId, warehouseId: 'wh_main', billNo: 'QA-BILL-1', challanNo: 'QA-CH-1',
    items: [{ poItemId: poItem.id, productId, receivedQty: 40, acceptedQty: 35, rejectedQty: 2, damagedQty: 3, rate: 25 }],
  });
  check('GRN create draft', grnCreate.status === 201 && !!grnCreate.data?.id, grnCreate);
  const grnId = grnCreate.data?.id;

  const overCreate = await m('POST', '/api/grn', {
    poId, warehouseId: 'wh_main',
    items: [{ poItemId: poItem.id, productId, receivedQty: 500, acceptedQty: 500, rate: 25 }],
  });
  const overId = overCreate.data?.id;
  const overPost = await m('POST', `/api/grn/${overId}`, { action: 'post' });
  check('GRN over-receipt rejected on post (409)', overPost.status === 409, overPost);

  const grnPost = await m('POST', `/api/grn/${grnId}`, { action: 'post' });
  check('GRN posted', grnPost.status === 200 && grnPost.data?.status === 'POSTED', grnPost);

  const grnPostAgain = await m('POST', `/api/grn/${grnId}`, { action: 'post' });
  check('GRN double post blocked (409)', grnPostAgain.status === 409, grnPostAgain);

  const [inv] = await conn.query('SELECT availableQuantity, damagedQuantity, totalQuantity FROM inventory WHERE productId = ? AND warehouseId = ?', [productId, 'wh_main']);
  check('inventory available = 35', Number(inv[0]?.availableQuantity) === 35, inv[0]);
  check('inventory damaged = 3', Number(inv[0]?.damagedQuantity) === 3, inv[0]);
  check('inventory total = 38', Number(inv[0]?.totalQuantity) === 38, inv[0]);

  const [ledger] = await conn.query('SELECT bucket, SUM(qtyDelta) AS total FROM stock_ledger WHERE productId = ? GROUP BY bucket', [productId]);
  const ledgerMap = Object.fromEntries(ledger.map((l) => [l.bucket, Number(l.total)]));
  check('ledger matches inventory (AVAILABLE 35, DAMAGED 3)', ledgerMap.AVAILABLE === 35 && ledgerMap.DAMAGED === 3, ledgerMap);

  const [poAfter] = await conn.query('SELECT receivedQty, acceptedQty FROM purchase_order_items WHERE id = ?', [poItem.id]);
  check('PO line counters updated (received 40, accepted 35)', Number(poAfter[0]?.receivedQty) === 40 && Number(poAfter[0]?.acceptedQty) === 35, poAfter[0]);

  const [poStatus] = await conn.query('SELECT status FROM purchase_orders WHERE id = ?', [poId]);
  check('PO status PARTIAL_RECEIVED', poStatus[0]?.status === 'PARTIAL_RECEIVED', poStatus[0]);

  // Concurrent double-post of the same GRN on two connections: exactly one may win.
  const grn2 = await m('POST', '/api/grn', {
    poId, warehouseId: 'wh_main',
    items: [{ poItemId: poItem.id, productId, receivedQty: 10, acceptedQty: 10, rate: 25 }],
  });
  const grn2Id = grn2.data?.id;
  const [r1, r2] = await Promise.all([
    m('POST', `/api/grn/${grn2Id}`, { action: 'post' }),
    c('POST', `/api/grn/${grn2Id}`, { action: 'post' }),
  ]);
  const wins = [r1, r2].filter((r) => r.status === 200).length;
  check('concurrent GRN post: exactly one wins', wins === 1, { r1: r1.status, r2: r2.status });

  const [inv2] = await conn.query('SELECT availableQuantity FROM inventory WHERE productId = ? AND warehouseId = ?', [productId, 'wh_main']);
  check('no double stock from concurrent post (45)', Number(inv2[0]?.availableQuantity) === 45, inv2[0]);
} finally {
  await conn.query('DELETE FROM stock_ledger WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM stock_movements WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM inventory WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM grn_items WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM grn_receipts WHERE poId IN (SELECT id FROM purchase_orders WHERE supplierId = ?)', [supplierId]);
  await conn.query('DELETE FROM purchase_order_items WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM purchase_orders WHERE supplierId = ?', [supplierId]);
  await conn.query('DELETE FROM mreq_items WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM mreq_requests WHERE requestorId IN (?, ?)', [makerId, checkerId]);
  await conn.query("DELETE FROM approval_steps WHERE requestId IN (SELECT id FROM approval_requests WHERE docType IN ('MREQ','PO') AND docId IN (SELECT id FROM mreq_requests WHERE requestorId IN (?,?)))", [makerId, checkerId]);
  await conn.query("DELETE FROM approval_requests WHERE docType IN ('MREQ','PO')");
  await conn.query('DELETE FROM idempotency_keys WHERE scopeKey LIKE ?', [`GRN:%`]);
  await conn.query('DELETE FROM products WHERE id = ?', [productId]);
  await conn.query('DELETE FROM suppliers WHERE id = ?', [supplierId]);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [makerId, checkerId]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [makerId, checkerId]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
