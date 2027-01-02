/**
 * Reservation → release, Material Return and Physical Count → approve → post.
 * Run (app must be running on :3000): node tests/integration/material-flow.mjs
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
const makerId = `usr_qa_mat_maker_${stamp}`;
const checkerId = `usr_qa_mat_checker_${stamp}`;
const makerPw = crypto.randomUUID();
const checkerPw = crypto.randomUUID();
const productId = `prod_qa_mat_${stamp}`;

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

const available = async () => {
  const [r] = await conn.query('SELECT availableQuantity, reservedQuantity FROM inventory WHERE productId = ? AND warehouseId = ?', [productId, 'wh_main']);
  return r[0] ?? { availableQuantity: 0, reservedQuantity: 0 };
};

try {
  const now = new Date().toISOString();
  await conn.query(
    `INSERT INTO products (id, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'QA Material Product', ?, '', 'PCS', 0, 0, ?, ?)`,
    [productId, `QAMAT-${stamp}`, now, now]
  );
  await mkUser(makerId, `qa-mat-maker-${stamp}@localhost`, makerPw);
  await mkUser(checkerId, `qa-mat-checker-${stamp}@localhost`, checkerPw);
  const maker = api(await login(`qa-mat-maker-${stamp}@localhost`, makerPw));
  const checker = api(await login(`qa-mat-checker-${stamp}@localhost`, checkerPw));

  // Seed stock through the adjustment engine (+10 available).
  const seed = await maker('POST', '/api/stock-adjustments', {
    adjustmentType: 'ADJUSTMENT', reason: 'QA seed',
    items: [{ productId, warehouseId: 'wh_main', bucket: 'AVAILABLE', qtyDelta: 10 }],
  });
  const seedOk = await checker('POST', `/api/approvals/${seed.data?.approvalId}`, { decision: 'APPROVED' });
  check('Seed +10 available', seed.status === 201 && seedOk.status === 200, seedOk);

  // ── Reservation ──
  const rsv = await maker('POST', '/api/reservations', {
    projectSite: 'QA Site', items: [{ productId, warehouseId: 'wh_main', quantity: 4 }],
  });
  check('Reservation created (201)', rsv.status === 201 && /^RSV-/.test(rsv.data?.docNo ?? ''), rsv);
  const invR = await available();
  check('Reserved 4, available 6 after reservation',
    Number(invR.availableQuantity) === 6 && Number(invR.reservedQuantity) === 4, invR);

  const rel = await maker('POST', `/api/reservations/${rsv.data.id}`, { action: 'release' });
  check('Reservation released', rel.status === 200 && rel.data?.status === 'RELEASED', rel);
  const invRel = await available();
  check('Available back to 10, reserved 0',
    Number(invRel.availableQuantity) === 10 && Number(invRel.reservedQuantity) === 0, invRel);

  const relAgain = await maker('POST', `/api/reservations/${rsv.data.id}`, { action: 'release' });
  check('Second release blocked (409)', relAgain.status === 409, relAgain.status);

  // ── Material Return ──
  const mrtn = await maker('POST', '/api/material-returns', {
    projectSite: 'QA Site', returnedBy: 'QA Site Engineer',
    items: [{ productId, warehouseId: 'wh_main', quantity: 3, conditionState: 'USABLE' }],
  });
  check('Material return posted (201)', mrtn.status === 201 && /^MRTN-/.test(mrtn.data?.docNo ?? ''), mrtn);
  const invM = await available();
  check('Available 13 after usable return', Number(invM.availableQuantity) === 13, invM);

  // ── Physical count ──
  const cnt = await maker('POST', '/api/stock-counts', { warehouseId: 'wh_main', countType: 'CYCLE', remarks: 'QA count' });
  check('Count created with snapshot lines', cnt.status === 201, cnt);
  const cntId = cnt.data?.id;

  const detail = await maker('GET', `/api/stock-counts/${cntId}`);
  const items = detail.data?.items ?? [];
  check('Count includes our product line', items.some((i) => i.productId === productId), items.length);

  const patchItems = items.map((i) => ({
    id: i.id,
    countedQty: i.productId === productId ? Number(i.systemQty) + 2 : Number(i.systemQty),
  }));
  const patch = await maker('PATCH', `/api/stock-counts/${cntId}`, { items: patchItems });
  check('Counted quantities saved', patch.status === 200 && patch.data?.updated === patchItems.length, patch);

  const submit = await maker('POST', `/api/stock-counts/${cntId}`, { action: 'submit' });
  check('Count submitted', submit.status === 200 && submit.data?.status === 'SUBMITTED', submit);

  const selfApprove = await maker('POST', `/api/stock-counts/${cntId}`, { action: 'approve' });
  check('Count self-approval blocked (403)', selfApprove.status === 403, selfApprove);

  const postBeforeApprove = await checker('POST', `/api/stock-counts/${cntId}`, { action: 'post' });
  check('Post before approval blocked (409)', postBeforeApprove.status === 409, postBeforeApprove.status);

  const approve = await checker('POST', `/api/stock-counts/${cntId}`, { action: 'approve' });
  check('Count approved by checker', approve.status === 200 && approve.data?.status === 'APPROVED', approve);

  const post = await checker('POST', `/api/stock-counts/${cntId}`, { action: 'post' });
  check('Count posted (only the +2 variance)', post.status === 200 && post.data?.posted === 1, post);

  const invC = await available();
  check('Available 15 after count posting', Number(invC.availableQuantity) === 15, invC);

  const postAgain = await checker('POST', `/api/stock-counts/${cntId}`, { action: 'post' });
  check('Double post blocked (409)', postAgain.status === 409, postAgain.status);

  const [ledger] = await conn.query(`SELECT COALESCE(SUM(qtyDelta),0) AS t FROM stock_ledger WHERE productId = ? AND bucket = 'AVAILABLE'`, [productId]);
  check('Ledger AVAILABLE = 15 (balance = ledger)', Number(ledger[0]?.t) === 15, ledger[0]);

  // ── Consumption register ──
  const cons = await maker('GET', '/api/consumption');
  check('Consumption register responds', cons.status === 200 && Array.isArray(cons.data?.rows), cons.status);
} finally {
  await conn.query('DELETE FROM stock_count_items WHERE productId = ?', [productId]);
  await conn.query("DELETE FROM stock_counts WHERE id IN (SELECT countId FROM stock_count_items WHERE countId LIKE 'cnt_%')");
  await conn.query('DELETE FROM stock_reservation_items WHERE productId = ?', [productId]);
  await conn.query("DELETE FROM stock_reservations WHERE docNo LIKE 'RSV-%' AND createdBy IN (?, ?)", [makerId, checkerId]);
  await conn.query('DELETE FROM material_return_items WHERE productId = ?', [productId]);
  await conn.query("DELETE FROM material_returns WHERE createdBy IN (?, ?)", [makerId, checkerId]);
  await conn.query('DELETE FROM stock_ledger WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM stock_movements WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM inventory WHERE productId = ?', [productId]);
  await conn.query('DELETE FROM stock_adjustment_items WHERE productId = ?', [productId]);
  await conn.query("DELETE FROM stock_adjustments WHERE adjustmentType = 'ADJUSTMENT' AND reason = 'QA seed'");
  await conn.query("DELETE FROM idempotency_keys WHERE scopeKey LIKE 'RSV:%' OR scopeKey LIKE 'RSVR:%' OR scopeKey LIKE 'MRTN:%' OR scopeKey LIKE 'COUNT:%' OR scopeKey LIKE 'ADJ:%'");
  await conn.query("DELETE FROM approval_steps WHERE requestId IN (SELECT id FROM approval_requests WHERE docType = 'COUNT')");
  await conn.query("DELETE FROM approval_requests WHERE docType = 'COUNT'");
  await conn.query('DELETE FROM products WHERE id = ?', [productId]);
  await conn.query('DELETE FROM company_memberships WHERE userId IN (?, ?)', [makerId, checkerId]);
  await conn.query('DELETE FROM users WHERE id IN (?, ?)', [makerId, checkerId]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
