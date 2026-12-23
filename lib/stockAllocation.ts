import type { PoolConnection, RowDataPacket } from '@/lib/sql-types';

/**
 * Shared-warehouse stock allocation helpers.
 *
 * A warehouse is either project-owned (`shared = 0` and `projectId` set) or
 * shared (`shared = 1`). Shared warehouses keep one physical inventory
 * balance and `stock_allocations` records how much of that balance is
 * committed to each project. Project-owned warehouses do not need rows here.
 */

export class AllocationError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function assertProjectInCompany(
  conn: PoolConnection,
  companyId: string,
  projectId: string
): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT id FROM projects WHERE id = ? AND companyId = ?',
    [projectId, companyId]
  );
  if (!rows[0]) throw new AllocationError(400, 'Unknown project');
}

/** Total quantity already allocated from a shared warehouse for a product. */
export async function allocatedTotal(
  conn: PoolConnection,
  companyId: string,
  productId: string,
  warehouseId: string
): Promise<number> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT COALESCE(SUM(quantity), 0) AS total
     FROM stock_allocations
     WHERE companyId = ? AND productId = ? AND warehouseId = ?`,
    [companyId, productId, warehouseId]
  );
  return Number(rows[0]?.total ?? 0);
}

/** Increase a project's allocation in a shared warehouse (after stock arrives). */
export async function addAllocation(
  conn: PoolConnection,
  opts: { companyId: string; projectId: string; productId: string; warehouseId: string; qty: number }
): Promise<void> {
  const { companyId, projectId, productId, warehouseId, qty } = opts;
  if (!(qty > 0)) return;
  await assertProjectInCompany(conn, companyId, projectId);
  await conn.query(
    `INSERT INTO stock_allocations (id, companyId, projectId, productId, warehouseId, quantity, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (projectId, productId, warehouseId)
     DO UPDATE SET quantity = stock_allocations.quantity + EXCLUDED.quantity, "updatedAt" = EXCLUDED."updatedAt"`,
    [`alloc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, companyId, projectId, productId, warehouseId, qty, new Date().toISOString(), new Date().toISOString()]
  );
}

/** Decrease a project's allocation; fails if the project does not hold enough. */
export async function consumeAllocation(
  conn: PoolConnection,
  opts: { companyId: string; projectId: string; productId: string; warehouseId: string; qty: number }
): Promise<number> {
  const { companyId, projectId, productId, warehouseId, qty } = opts;
  if (!(qty > 0)) return 0;
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id, quantity FROM stock_allocations
     WHERE companyId = ? AND projectId = ? AND productId = ? AND warehouseId = ?
     FOR UPDATE`,
    [companyId, projectId, productId, warehouseId]
  );
  const row = rows[0];
  const held = Number(row?.quantity ?? 0);
  if (!row || held + 1e-9 < qty) {
    throw new AllocationError(
      409,
      `Insufficient allocated stock for this project in the shared warehouse (allocated ${held}, required ${qty})`
    );
  }
  const next = held - qty;
  await conn.query(
    `UPDATE stock_allocations SET quantity = ?, "updatedAt" = ? WHERE id = ?`,
    [next, new Date().toISOString(), row.id]
  );
  return next;
}

/** Validate that a shared warehouse can allocate `qty` more of a product. */
export async function assertAllocatable(
  conn: PoolConnection,
  opts: { companyId: string; productId: string; warehouseId: string; qty: number }
): Promise<{ available: number; alreadyAllocated: number }> {
  const [inv] = await conn.query<RowDataPacket[]>(
    'SELECT availableQuantity FROM inventory WHERE companyId = ? AND productId = ? AND warehouseId = ? FOR UPDATE',
    [opts.companyId, opts.productId, opts.warehouseId]
  );
  const available = Number(inv[0]?.availableQuantity ?? 0);
  const already = await allocatedTotal(conn, opts.companyId, opts.productId, opts.warehouseId);
  const unallocated = available - already;
  if (opts.qty > unallocated + 1e-9) {
    throw new AllocationError(
      409,
      `Cannot allocate ${opts.qty}: only ${Math.max(unallocated, 0)} available unallocated stock in this warehouse`
    );
  }
  return { available, alreadyAllocated: already };
}
