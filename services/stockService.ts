import { PoolConnection, RowDataPacket } from '@/lib/sql-types';
import crypto from 'crypto';

/**
 * Central atomic stock posting service.
 *
 * All stock changes (GRN, MIS, returns, transfers, adjustments) must go through
 * postStockEvent inside ONE InnoDB transaction on ONE connection. It:
 *  - enforces idempotency (unique scope key + payload hash),
 *  - locks the inventory row (SELECT ... FOR UPDATE),
 *  - rejects negative buckets,
 *  - keeps totalQuantity = available + reserved + damaged + lost,
 *  - appends to the immutable stock_ledger and legacy stock_movements.
 */

export class StockError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const BUCKET_COLUMNS: Record<string, string> = {
  AVAILABLE: 'availableQuantity',
  RESERVED: 'reservedQuantity',
  DAMAGED: 'damagedQuantity',
  LOST: 'lostQuantity',
};

export interface StockEventInput {
  companyId: string;
  productId: string;
  warehouseId: string;
  bucket?: keyof typeof BUCKET_COLUMNS;
  qtyDelta: number;
  unitCost?: number | null;
  sourceType: string;
  sourceId: string;
  sourceLineId?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  /** Project attribution for the ledger entry (shared-warehouse allocation). */
  projectId?: string | null;
  /** Optional bin attribution; when warehouse bin tracking is on, defaults to the unallocated bin. */
  binId?: string | null;
  /** Unique per logical operation, e.g. `GRN:${grnId}:${lineId}:POST`. */
  idempotencyScope?: string | null;
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function assertFiniteQuantity(qty: number): void {
  if (!Number.isFinite(qty) || qty === 0) throw new StockError(400, 'Quantity must be a non-zero finite number');
  if (Math.abs(qty) > 1e12) throw new StockError(400, 'Quantity out of range');
}

export async function postStockEvent(
  conn: PoolConnection,
  input: StockEventInput
): Promise<{ duplicate: boolean; ledgerId: string }> {
  const bucket = input.bucket ?? 'AVAILABLE';
  const column = BUCKET_COLUMNS[bucket];
  if (!column) throw new StockError(400, `Unsupported bucket: ${bucket}`);
  assertFiniteQuantity(input.qtyDelta);

  // Idempotency: one effect per scope key; same key with a different payload is rejected.
  if (input.idempotencyScope) {
    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify([
        input.companyId, input.productId, input.warehouseId, bucket,
        input.qtyDelta, input.sourceType, input.sourceId, input.sourceLineId ?? null,
      ]))
      .digest('hex');
    try {
      await conn.query(
        'INSERT INTO idempotency_keys (id, scopeKey, payloadHash, status) VALUES (?, ?, ?, ?)',
        [newId('idem'), input.idempotencyScope, payloadHash, 'DONE']
      );
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code !== 'ER_DUP_ENTRY' && code !== '23505') throw err;
      const [existing] = await conn.query<RowDataPacket[]>(
        'SELECT payloadHash FROM idempotency_keys WHERE scopeKey = ?',
        [input.idempotencyScope]
      );
      if (existing[0]?.payloadHash !== payloadHash) {
        throw new StockError(409, 'Idempotency key reused with a different payload');
      }
      return { duplicate: true, ledgerId: '' };
    }
  }

  // Ensure the balance row exists (safe under concurrency), then lock it.
  await conn.query(
    `INSERT INTO inventory (id, companyId, productId, warehouseId, totalQuantity, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, lastUpdated)
     VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, ?)
     ON CONFLICT (productId, warehouseId) DO NOTHING`,
    [newId('inv'), input.companyId, input.productId, input.warehouseId, new Date().toISOString()]
  );

  const [locked] = await conn.query<RowDataPacket[]>(
    `SELECT availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, companyId
     FROM inventory WHERE productId = ? AND warehouseId = ? AND companyId = ? FOR UPDATE`,
    [input.productId, input.warehouseId, input.companyId]
  );
  const balance = locked[0];
  if (!balance) throw new StockError(500, 'Inventory row missing after upsert');
  if (String(balance.companyId) !== input.companyId) {
    throw new StockError(409, 'Inventory row belongs to a different company');
  }

  // Lock the warehouse row: serializes capacity checks and bin bookkeeping for
  // concurrent receipts into the same warehouse.
  const [warehouse] = await conn.query<RowDataPacket[]>(
    'SELECT id, capacity, capacityMode, warningThreshold, enforcement, binTracking FROM warehouses WHERE id = ? AND companyId = ? FOR UPDATE',
    [input.warehouseId, input.companyId]
  );
  const wh = warehouse[0];

  // Capacity guard: only physical additions (AVAILABLE / DAMAGED) can overflow.
  if (wh && input.qtyDelta > 0 && (bucket === 'AVAILABLE' || bucket === 'DAMAGED')) {
    const capacity = Number(wh.capacity ?? 0);
    if (capacity > 0 && String(wh.capacityMode ?? 'QUANTITY') === 'QUANTITY') {
      const [usageRow] = await conn.query<RowDataPacket[]>(
        `SELECT COALESCE(SUM(COALESCE(availableQuantity, 0) + COALESCE(reservedQuantity, 0) + COALESCE(damagedQuantity, 0)), 0) AS n
           FROM inventory WHERE warehouseId = ? AND companyId = ?`,
        [input.warehouseId, input.companyId]
      );
      const projected = Number(usageRow[0]?.n ?? 0) + input.qtyDelta;
      if (projected > capacity && String(wh.enforcement ?? 'WARN') === 'STRICT') {
        throw new StockError(409, `Warehouse capacity exceeded (capacity ${capacity}, projected ${projected})`);
      }
    }
  }

  // Bin-level mirror: when the warehouse tracks bins, every posting also moves
  // the matching bin balance so bin sums always reconcile with inventory.
  let binId: string | null = null;
  if (wh && Number(wh.binTracking) === 1) {
    if (input.binId) {
      const [bin] = await conn.query<RowDataPacket[]>('SELECT id FROM bins WHERE id = ? AND warehouseId = ? AND companyId = ?', [input.binId, input.warehouseId, input.companyId]);
      if (!bin.length) throw new StockError(400, 'Unknown bin for this warehouse');
      binId = String(bin[0].id);
    } else {
      const [def] = await conn.query<RowDataPacket[]>('SELECT id FROM bins WHERE warehouseId = ? AND companyId = ? ORDER BY CASE WHEN code LIKE ? THEN 0 ELSE 1 END, code LIMIT 1', [input.warehouseId, input.companyId, 'UNALLOC-%']);
      if (def.length) {
        binId = String(def[0].id);
      } else {
        binId = newId('bin');
        await conn.query(
          `INSERT INTO bins (id, companyId, code, name, status, warehouseId, binType) VALUES (?, ?, ?, 'Unallocated', 'ACTIVE', ?, 'GENERAL')`,
          [binId, input.companyId, `UNALLOC-${input.warehouseId.slice(-6)}`, input.warehouseId]
        );
      }
    }
    await conn.query(
      `INSERT INTO bin_stock (id, companyId, binId, productId, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, totalQuantity, lastUpdated)
       VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, ?) ON CONFLICT (binId, productId) DO NOTHING`,
      [newId('bs'), input.companyId, binId, input.productId, new Date().toISOString()]
    );
    const [bs] = await conn.query<RowDataPacket[]>(
      'SELECT availableQuantity, reservedQuantity, damagedQuantity, lostQuantity FROM bin_stock WHERE binId = ? AND productId = ? FOR UPDATE',
      [binId, input.productId]
    );
    const binRow = bs[0];
    if (binRow) {
      const binCurrent = Number(binRow[column] ?? 0);
      const binNext = binCurrent + input.qtyDelta;
      if (binNext < 0) throw new StockError(409, `Insufficient ${bucket.toLowerCase()} stock in bin (have ${binCurrent}, need ${Math.abs(input.qtyDelta)})`);
      const bucketSum = ['availableQuantity', 'reservedQuantity', 'damagedQuantity', 'lostQuantity']
        .reduce((sum, c) => sum + Number(binRow[c] ?? 0), 0) - binCurrent + binNext;
      await conn.query(
        `UPDATE bin_stock SET ${column} = ?, totalQuantity = ?, lastUpdated = ? WHERE binId = ? AND productId = ?`,
        [binNext, bucketSum, new Date().toISOString(), binId, input.productId]
      );
    }
  }

  const current = Number(balance[column] ?? 0);
  const next = current + input.qtyDelta;
  if (next < 0) {
    throw new StockError(409, `Insufficient ${bucket.toLowerCase()} stock (have ${current}, need ${Math.abs(input.qtyDelta)})`);
  }

  // totalQuantity = available + reserved + damaged + lost.
  // In a single UPDATE every SET right-hand side sees the pre-update row, so
  // recompute the total from the post-update bucket values instead of
  // referencing the (stale) column expressions.
  const balanceValues = [
    Number(balance.availableQuantity ?? 0),
    Number(balance.reservedQuantity ?? 0),
    Number(balance.damagedQuantity ?? 0),
    Number(balance.lostQuantity ?? 0),
  ];
  const othersTotal = balanceValues.reduce((a, b) => a + b, 0) - current;
  const nextTotal = othersTotal + next;
  await conn.query(
    `UPDATE inventory
     SET ${column} = ?,
         totalQuantity = ?,
         lastUpdated = ?
     WHERE productId = ? AND warehouseId = ?`,
    [next, nextTotal, new Date().toISOString(), input.productId, input.warehouseId]
  );

  // Legacy movement row (existing UI/reports read this table).
  await conn.query(
    `INSERT INTO stock_movements (id, companyId, productId, warehouseId, type, quantity, reason, reference, performedBy, notes, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [newId('mv'), input.companyId, input.productId, input.warehouseId, input.sourceType,
     Math.abs(input.qtyDelta), bucket, input.sourceId, input.actorName ?? null, null, new Date().toISOString()]
  );

  const ledgerId = newId('led');
  await conn.query(
    `INSERT INTO stock_ledger (id, companyId, productId, warehouseId, binId, bucket, qtyDelta, unitCost, sourceType, sourceId, sourceLineId, event, actorId, actorName, projectId)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POST', ?, ?, ?)`,
    [ledgerId, input.companyId, input.productId, input.warehouseId, binId, bucket, input.qtyDelta,
     input.unitCost ?? null, input.sourceType, input.sourceId, input.sourceLineId ?? null,
     input.actorId ?? null, input.actorName ?? null, input.projectId ?? null]
  );

  return { duplicate: false, ledgerId };
}

/** Balance-vs-ledger reconciliation for one product/warehouse pair. */
export async function reconcileStock(
  conn: PoolConnection,
  opts: { companyId: string; productId: string; warehouseId: string }
): Promise<{ ok: boolean; diffs: Record<string, { balance: number; ledger: number }> }> {
  const [balances] = await conn.query<RowDataPacket[]>(
    `SELECT availableQuantity, reservedQuantity, damagedQuantity, lostQuantity
     FROM inventory WHERE productId = ? AND warehouseId = ?`,
    [opts.productId, opts.warehouseId]
  );
  const [ledger] = await conn.query<RowDataPacket[]>(
    `SELECT bucket, COALESCE(SUM(qtyDelta), 0) AS total FROM stock_ledger
     WHERE companyId = ? AND productId = ? AND warehouseId = ?
     GROUP BY bucket`,
    [opts.companyId, opts.productId, opts.warehouseId]
  );

  const map: Record<string, string> = {
    AVAILABLE: 'availableQuantity', RESERVED: 'reservedQuantity',
    DAMAGED: 'damagedQuantity', LOST: 'lostQuantity',
  };
  const ledgerTotals = Object.fromEntries(ledger.map((l) => [l.bucket, Number(l.total)]));
  const diffs: Record<string, { balance: number; ledger: number }> = {};
  for (const [bucket, col] of Object.entries(map)) {
    const balance = Number(balances[0]?.[col] ?? 0);
    const led = ledgerTotals[bucket] ?? 0;
    if (Math.abs(balance - led) > 1e-6) diffs[bucket] = { balance, ledger: led };
  }
  return { ok: Object.keys(diffs).length === 0, diffs };
}
