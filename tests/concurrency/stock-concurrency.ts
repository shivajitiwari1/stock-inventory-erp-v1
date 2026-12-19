/**
 * Concurrency & integrity tests for the shared ERP engines.
 * Runs against the real Supabase PostgreSQL tenant schema, never mocks.
 *
 * Required env: DATABASE_URL, TEST_TENANT_SCHEMA (e.g. erp_tenant_acme_1f03f6cb)
 * Run: npx ts-node --transpile-only --compiler-options {"module":"commonjs"} tests/concurrency/stock-concurrency.ts
 */
import fs from 'fs';
import { createPool, type Pool, type Connection } from '../../lib/sql';
import type { RowDataPacket } from '../../lib/sql-types';
import { postStockEvent, reconcileStock, StockError } from '../../services/stockService';
import { allocateDocumentNumber, fiscalYearFor } from '../../services/sequenceService';
import { submitForApproval, decideApproval, ApprovalError } from '../../services/approvalService';

// Local credentials from .env (never printed).
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const schema = process.env.TEST_TENANT_SCHEMA;
if (!schema || !process.env.DATABASE_URL) {
  console.error('DATABASE_URL and TEST_TENANT_SCHEMA are required');
  process.exit(1);
}
const pool: Pool = createPool({
  connectionString: process.env.DATABASE_URL,
  schema,
  ssl: { rejectUnauthorized: false },
});
const companyId = process.env.TEST_COMPANY_ID ?? 'company_qa';
const warehouseId = process.env.TEST_WAREHOUSE_ID ?? 'wh_main';
const productId = `prod_qa_conc_${Date.now()}`;

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
}

async function withTx<T>(fn: (conn: Connection) => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const value = await fn(conn);
    await conn.commit();
    return { ok: true, value };
  } catch (error) {
    try { await conn.rollback(); } catch { /* ignore */ }
    return { ok: false, error };
  } finally {
    conn.release();
  }
}

async function main() {
  const now = new Date().toISOString();
  await pool.query(
    `INSERT INTO products (id, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
     VALUES (?, 'QA Concurrency Product', ?, '', 'PCS', 0, 0, ?, ?)`,
    [productId, `QA-${productId.slice(-10)}`, now, now]
  );

  try {
    // 1. Seed 100 units through the engine itself.
    const seed = await withTx((c) => postStockEvent(c, {
      companyId, productId, warehouseId, qtyDelta: 100,
      sourceType: 'ADJUSTMENT', sourceId: 'qa-seed', actorId: 'qa', actorName: 'QA',
    }));
    check('seed 100 units via engine', seed.ok);

    // 2. Concurrent issues 80 and 50 from 100: exactly one may win.
    const [a, b] = await Promise.all([
      withTx((c) => postStockEvent(c, { companyId, productId, warehouseId, qtyDelta: -80, sourceType: 'MIS', sourceId: 'qa-a' })),
      withTx((c) => postStockEvent(c, { companyId, productId, warehouseId, qtyDelta: -50, sourceType: 'MIS', sourceId: 'qa-b' })),
    ]);
    const wins = [a, b].filter((r) => r.ok).length;
    check('exactly one concurrent issue succeeds', wins === 1, { a: a.ok, b: b.ok });

    const conn = await pool.getConnection();
    const [balRows] = await conn.query<RowDataPacket[]>('SELECT availableQuantity FROM inventory WHERE productId = ? AND warehouseId = ?', [productId, warehouseId]);
    const remaining = Number(balRows[0]?.availableQuantity ?? -1);
    check('remaining stock is 20 or 50, never negative', remaining === 20 || remaining === 50, remaining);

    const recon = await reconcileStock(conn, { companyId, productId, warehouseId });
    check('balance reconciles with ledger', recon.ok, recon.diffs);

    // 3. Idempotency: same key twice = one effect; different payload = rejected.
    const scope = `QA:${productId}:idem`;
    const first = await withTx((c) => postStockEvent(c, { companyId, productId, warehouseId, qtyDelta: -5, sourceType: 'MIS', sourceId: 'qa-idem', idempotencyScope: scope }));
    const repeat = await withTx((c) => postStockEvent(c, { companyId, productId, warehouseId, qtyDelta: -5, sourceType: 'MIS', sourceId: 'qa-idem', idempotencyScope: scope }));
    check('repeat with same key is a duplicate', first.ok && repeat.ok && repeat.value.duplicate === true);
    const conflict = await withTx((c) => postStockEvent(c, { companyId, productId, warehouseId, qtyDelta: -9, sourceType: 'MIS', sourceId: 'qa-idem', idempotencyScope: scope }));
    check('same key with different payload rejected (409)', !conflict.ok && conflict.error instanceof StockError && (conflict.error as StockError).status === 409);

    // 4. Over-issue is rejected and leaves no partial effect.
    const over = await withTx((c) => postStockEvent(c, { companyId, productId, warehouseId, qtyDelta: -100000, sourceType: 'MIS', sourceId: 'qa-over' }));
    check('over-issue rejected', !over.ok);
    const recon2 = await reconcileStock(conn, { companyId, productId, warehouseId });
    check('no partial effect after rejected issue', recon2.ok, recon2.diffs);

    // 5. Sequence allocation under concurrency: all numbers unique.
    const fy = fiscalYearFor();
    const numbers = await Promise.all(
      Array.from({ length: 20 }, () => withTx((c) => allocateDocumentNumber(c, { companyId, docType: 'TST', fiscalYear: fy, prefix: 'TST-' })))
    );
    const okNumbers = numbers.filter((n) => n.ok).map((n) => (n as { value: string }).value);
    check('20 concurrent sequence allocations succeed', okNumbers.length === 20, okNumbers.length);
    check('all allocated numbers are unique', new Set(okNumbers).size === okNumbers.length);

    // 6. Approval engine: self-approval and double approval blocked.
    const sub = await withTx((c) => submitForApproval(c, {
      companyId, docType: 'QADOC', docId: 'qa-doc-1', requestedBy: 'usr_maker',
      steps: [{ requiredRole: 'ADMIN' }],
    }));
    check('approval submitted', sub.ok);
    const requestId = sub.ok ? sub.value.requestId : '';
    const self = await withTx((c) => decideApproval(c, { requestId, approverId: 'usr_maker', approverRole: 'ADMIN', decision: 'APPROVED' }));
    check('self-approval rejected (403)', !self.ok && (self.error as ApprovalError).status === 403);
    const checker = await withTx((c) => decideApproval(c, { requestId, approverId: 'usr_checker', approverRole: 'ADMIN', decision: 'APPROVED' }));
    check('checker approval succeeds', checker.ok && checker.value.status === 'APPROVED');
    const again = await withTx((c) => decideApproval(c, { requestId, approverId: 'usr_checker2', approverRole: 'ADMIN', decision: 'APPROVED' }));
    check('double approval rejected (409)', !again.ok && (again.error as ApprovalError).status === 409);

    conn.release();
  } finally {
    await pool.query('DELETE FROM stock_ledger WHERE productId = ?', [productId]);
    await pool.query('DELETE FROM stock_movements WHERE productId = ?', [productId]);
    await pool.query('DELETE FROM inventory WHERE productId = ?', [productId]);
    await pool.query('DELETE FROM products WHERE id = ?', [productId]);
    await pool.query('DELETE FROM idempotency_keys WHERE scopeKey LIKE ?', [`QA:${productId}%`]);
    await pool.query("DELETE FROM document_sequences WHERE docType = 'TST'");
    await pool.query("DELETE FROM approval_steps WHERE requestId IN (SELECT id FROM approval_requests WHERE docType = 'QADOC')");
    await pool.query("DELETE FROM approval_requests WHERE docType = 'QADOC'");
    await pool.end();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => { console.error('TEST RUN FAILED:', err); process.exit(1); });
