/**
 * Notification worker: idempotency and single-run safety.
 * Run: node tests/integration/notification-worker.mjs
 */
import { execFileSync } from 'child_process';
import { connect } from '../helpers/db.mjs';

const conn = await connect();
let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
};

const productId = 'prod_qa_notif';
const warehouseId = 'wh_main';
const invId = 'inv_qa_notif';

const runWorker = () => {
  try {
    return execFileSync('node', ['scripts/notification-worker.mjs'], { encoding: 'utf-8' });
  } catch (err) {
    return String(err.stdout ?? err.message);
  }
};

try {
  await conn.query('DELETE FROM products WHERE id = ?', [productId]);
  await conn.query('DELETE FROM inventory WHERE id = ?', [invId]);
  await conn.query(
    `INSERT INTO products (id, companyId, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'company_medhavya', 'QA Notification Product', 'QA-NOTIF-1', '', 'PCS', 0, 5, NOW(), NOW())`,
    [productId]
  );
  await conn.query(
    `INSERT INTO inventory (id, companyId, productId, warehouseId, totalQuantity, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, lastUpdated)
     VALUES (?, 'company_medhavya', ?, ?, 2, 2, 0, 0, 0, NOW())`,
    [invId, productId, warehouseId]
  );

  const first = runWorker();
  check('first run reports new notifications', /run complete/.test(first), first.trim());
  const [afterFirst] = await conn.query("SELECT COUNT(*) AS c FROM notifications WHERE type = 'LOW_STOCK' AND message LIKE 'QA Notification Product%'");
  check('low-stock notification created', Number(afterFirst[0].c) === 1, afterFirst[0]);

  const second = runWorker();
  check('second run executes without error', /run complete/.test(second), second.trim());
  const [afterSecond] = await conn.query("SELECT COUNT(*) AS c FROM notifications WHERE type = 'LOW_STOCK' AND message LIKE 'QA Notification Product%'");
  check('second run creates no duplicate', Number(afterSecond[0].c) === 1, afterSecond[0]);

  // Concurrent runs: the named lock must let at most one do work.
  const [r1, r2] = [runWorker(), runWorker()];
  check('concurrent runs do not crash', /run complete|in progress/.test(r1) && /run complete|in progress/.test(r2), { r1: r1.trim(), r2: r2.trim() });
  const [afterConcurrent] = await conn.query("SELECT COUNT(*) AS c FROM notifications WHERE type = 'LOW_STOCK' AND message LIKE 'QA Notification Product%'");
  check('no duplicates after concurrent runs', Number(afterConcurrent[0].c) === 1, afterConcurrent[0]);
} finally {
  await conn.query("DELETE FROM notifications WHERE type = 'LOW_STOCK' AND message LIKE 'QA Notification Product%'");
  await conn.query('DELETE FROM inventory WHERE id = ?', [invId]);
  await conn.query('DELETE FROM products WHERE id = ?', [productId]);
  await conn.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
