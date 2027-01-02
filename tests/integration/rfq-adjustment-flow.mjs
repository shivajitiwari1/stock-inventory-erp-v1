/**
 * RFQ → supplier quotation → comparison, and stock adjustment / scrap posting.
 * Run (app must be running on :3000): node tests/integration/rfq-adjustment-flow.mjs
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
const makerId = `usr_qa_rfq_maker_${stamp}`;
const checkerId = `usr_qa_rfq_checker_${stamp}`;
const makerPw = crypto.randomUUID();
const checkerPw = crypto.randomUUID();
const productId = `prod_qa_rfq_${stamp}`;
const product2Id = `prod_qa_adj_${stamp}`;
const supplierId = `sup_qa_rfq_${stamp}`;

async function mkUser(id, email, pw) {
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
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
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
     VALUES (?, 'QA RFQ Product', ?, '', 'PCS', 0, 0, ?, ?)`,
    [productId, `QARFQ-${stamp}`, now, now]
  );
  await conn.query(
    `INSERT INTO products (id, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'QA Adjust Product', ?, '', 'PCS', 0, 0, ?, ?)`,
    [product2Id, `QAADJ-${stamp}`, now, now]
  );
  await conn.query(
    `INSERT INTO suppliers (id, name, status, createdAt) VALUES (?, 'QA RFQ Supplier', 'ACTIVE', ?)`,
    [supplierId, now]
  );
  await mkUser(makerId, `qa-rfq-maker-${stamp}@localhost`, makerPw);
  await mkUser(checkerId, `qa-rfq-checker-${stamp}@localhost`, checkerPw);

  const maker = api(await login(`qa-rfq-maker-${stamp}@localhost`, makerPw));
  const checker = api(await login(`qa-rfq-checker-${stamp}@localhost`, checkerPw));

  // ── RFQ ──
  const rfqCreate = await maker('POST', '/api/rfqs', {
    title: 'QA RFQ', items: [{ productId, quantity: 20 }],
  });
  check('RFQ create draft (201, docNo allocated)', rfqCreate.status === 201 && /^RFQ-/.test(rfqCreate.data?.docNo ?? ''), rfqCreate);
  const rfqId = rfqCreate.data?.id;

  const rfqSubmit = await maker('POST', `/api/rfqs/${rfqId}`, { action: 'submit' });
  check('RFQ submit', rfqSubmit.status === 200 && rfqSubmit.data?.status === 'SUBMITTED', rfqSubmit);

  const selfApprove = await maker('POST', `/api/rfqs/${rfqId}`, { action: 'approve' });
  check('RFQ self-approval blocked (403)', selfApprove.status === 403, selfApprove);

  const rfqApprove = await checker('POST', `/api/rfqs/${rfqId}`, { action: 'approve' });
  check('RFQ approved by checker', rfqApprove.status === 200 && rfqApprove.data?.status === 'APPROVED', rfqApprove);

  const rfqDetail = await maker('GET', `/api/rfqs/${rfqId}`);
  const rfqItem = rfqDetail.data?.items?.[0];
  check('RFQ detail exposes item', !!rfqItem?.id, rfqDetail.status);

  // ── Quotation ──
  const qtnCreate = await maker('POST', '/api/quotations', {
    rfqId, supplierId,
    items: [{ rfqItemId: rfqItem.id, productId, quantity: 20, rate: 12.5, taxPercent: 18 }],
  });
  check('Quotation create (201, total 295)', qtnCreate.status === 201 && Number(qtnCreate.data?.totalAmount) === 295, qtnCreate);
  const qtnId = qtnCreate.data?.id;

  check('Quotation submit', (await maker('POST', `/api/quotations/${qtnId}`, { action: 'submit' })).data?.status === 'SUBMITTED');

  const select = await checker('POST', `/api/quotations/${qtnId}`, { action: 'select' });
  check('Quotation selected by checker', select.status === 200 && select.data?.status === 'SELECTED', select);

  // ── Comparison ──
  const cmp = await maker('GET', `/api/rfqs/${rfqId}/comparison`);
  check('Comparison returns items + quotations + quote lines',
    cmp.status === 200 && cmp.data?.items?.length === 1 && cmp.data?.quotations?.length === 1 && cmp.data?.quotationItems?.length === 1,
    cmp.status);

  // ── Stock adjustment (available +10) ──
  const adj1 = await maker('POST', '/api/stock-adjustments', {
    adjustmentType: 'ADJUSTMENT', reason: 'QA opening correction',
    items: [{ productId: product2Id, warehouseId: 'wh_main', bucket: 'AVAILABLE', qtyDelta: 10 }],
  });
  const adjOk = await checker('POST', `/api/approvals/${adj1.data?.approvalId}`, { decision: 'APPROVED' });
  check('Adjustment +10 approved by checker', adj1.status === 201 && adjOk.status === 200 && /^ADJ-/.test(adj1.data?.docNo ?? ''), adj1);

  const [inv1] = await conn.query('SELECT availableQuantity FROM inventory WHERE productId = ? AND warehouseId = ?', [product2Id, 'wh_main']);
  check('Inventory available = 10', Number(inv1[0]?.availableQuantity) === 10, inv1[0]);

  const [led1] = await conn.query("SELECT COALESCE(SUM(qtyDelta),0) AS t FROM stock_ledger WHERE productId = ? AND bucket = 'AVAILABLE'", [product2Id]);
  check('Ledger AVAILABLE = 10 (balance = ledger)', Number(led1[0]?.t) === 10, led1[0]);

  // ── Negative stock rejected ──
  const adjNeg = await maker('POST', '/api/stock-adjustments', {
    adjustmentType: 'ADJUSTMENT', reason: 'QA over-deduct',
    items: [{ productId: product2Id, warehouseId: 'wh_main', bucket: 'AVAILABLE', qtyDelta: -20 }],
  });
  check('Adjustment below zero rejected (409)', adjNeg.status === 409, adjNeg.status);

  // ── Scrap: move 4 from AVAILABLE to DAMAGED ──
  const scrap = await maker('POST', '/api/stock-adjustments', {
    adjustmentType: 'SCRAP', reason: 'QA broken pieces',
    items: [
      { productId: product2Id, warehouseId: 'wh_main', bucket: 'AVAILABLE', qtyDelta: -4 },
      { productId: product2Id, warehouseId: 'wh_main', bucket: 'DAMAGED', qtyDelta: 4 },
    ],
  });
  const scrapOk = await checker('POST', `/api/approvals/${scrap.data?.approvalId}`, { decision: 'APPROVED' });
  check('Scrap approved by checker', scrap.status === 201 && scrapOk.status === 200 && /^SCR-/.test(scrap.data?.docNo ?? ''), scrap);

  const [inv2] = await conn.query('SELECT availableQuantity, damagedQuantity, totalQuantity FROM inventory WHERE productId = ? AND warehouseId = ?', [product2Id, 'wh_main']);
  check('After scrap: available 6, damaged 4, total 10',
    Number(inv2[0]?.availableQuantity) === 6 && Number(inv2[0]?.damagedQuantity) === 4 && Number(inv2[0]?.totalQuantity) === 10, inv2[0]);

  const [led2] = await conn.query('SELECT bucket, SUM(qtyDelta) AS t FROM stock_ledger WHERE productId = ? GROUP BY bucket', [product2Id]);
  const map = Object.fromEntries(led2.map((l) => [l.bucket, Number(l.t)]));
  check('Ledger matches buckets (AVAILABLE 6, DAMAGED 4)', map.AVAILABLE === 6 && map.DAMAGED === 4, map);

  // ── RBAC: unauthenticated denied ──
  const anon = await fetch(base + '/api/rfqs');
  check('Unauthenticated RFQ list denied (401)', anon.status === 401, anon.status);
} finally {
  await conn.query('DELETE FROM stock_adjustment_items WHERE productId = ?', [product2Id]);
  await conn.query(`DELETE FROM stock_adjustments WHERE id IN (SELECT adjustmentId FROM stock_adjustment_items WHERE adjustmentId LIKE 'adj_%')`);
  await conn.query('DELETE FROM stock_ledger WHERE productId IN (?, ?)', [product2Id, productId]);
  await conn.query('DELETE FROM stock_movements WHERE productId IN (?, ?)', [product2Id, productId]);
  await conn.query('DELETE FROM inventory WHERE productId IN (?, ?)', [product2Id, productId]);
  await conn.query('DELETE FROM quotation_items WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM supplier_quotations WHERE supplierId = ?', [supplierId]);
  await conn.query('DELETE FROM rfq_items WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM rfqs WHERE createdBy IN (?, ?)', [makerId, checkerId]);
  await conn.query("DELETE FROM approval_steps WHERE requestId IN (SELECT id FROM approval_requests WHERE docType = 'RFQ')");
  await conn.query("DELETE FROM approval_requests WHERE docType = 'RFQ'");
  await conn.query("DELETE FROM idempotency_keys WHERE scopeKey LIKE 'ADJ:%'");
  await conn.query('DELETE FROM products WHERE id IN (?, ?)', [productId, product2Id]);
  await conn.query('DELETE FROM suppliers WHERE id = ?', [supplierId]);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [makerId, checkerId]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [makerId, checkerId]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
