import type { PoolConnection, RowDataPacket } from '@/lib/sql-types';
import { validateClassification, type Classification } from '@/lib/classification';

export type InventoryClassification = {
  projectId: string | null;
  departmentId: string | null;
  workLocationId: string | null;
  costCentreId: string | null;
};

const FIELDS = ['projectId', 'departmentId', 'workLocationId', 'costCentreId'] as const;

export function emptyInventoryClassification(): InventoryClassification {
  return { projectId: null, departmentId: null, workLocationId: null, costCentreId: null };
}

export function pickInventoryClassification(source: Record<string, unknown> | null | undefined): InventoryClassification {
  if (!source) return emptyInventoryClassification();
  const out = emptyInventoryClassification();
  for (const f of FIELDS) {
    const v = source[f];
    const s = typeof v === 'string' ? v.trim() : (v == null ? '' : String(v).trim());
    out[f] = s || null;
  }
  return out;
}

/** Validate inventory classification refs belong to company and are internally consistent. */
export async function validateInventoryClassification(
  companyId: string,
  input: Partial<InventoryClassification>,
  opts: { requireProject?: boolean; requireAny?: boolean } = {}
): Promise<InventoryClassification> {
  const cleaned: Classification = {};
  for (const f of FIELDS) cleaned[f] = (input[f] ?? null) as string | null;

  const validated = await validateClassification(async (sql, params) => {
    const { d1Query } = await import('@/lib/d1');
    return d1Query(sql, params as unknown[]);
  }, companyId, cleaned);

  const out = emptyInventoryClassification();
  for (const f of FIELDS) out[f] = ((validated[f] as string | null | undefined) ?? null) as string | null;

  if (opts.requireProject && !out.projectId) {
    throw Object.assign(new Error('projectId is required'), { status: 400 });
  }
  if (opts.requireAny && !out.projectId && !out.departmentId && !out.workLocationId && !out.costCentreId) {
    throw Object.assign(new Error('At least one classification (project, department, work location or cost centre) is required'), { status: 400 });
  }
  return out;
}

/** Ensure selected project matches the warehouse's owning project (unless warehouse is shared). */
export async function assertWarehouseProjectMatch(
  conn: PoolConnection,
  companyId: string,
  warehouseId: string,
  projectId: string | null
): Promise<{ warehouseProjectId: string | null; shared: boolean }> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT id, projectId, shared FROM warehouses WHERE id = ? AND companyId = ? LIMIT 1',
    [warehouseId, companyId]
  );
  const wh = rows[0];
  if (!wh) throw Object.assign(new Error('Unknown warehouse'), { status: 400 });
  const warehouseProjectId = wh.projectId ? String(wh.projectId) : null;
  const shared = Number((wh as Record<string, unknown>).shared ?? 0) === 1;
  if (projectId && warehouseProjectId && projectId !== warehouseProjectId && !shared) {
    throw Object.assign(new Error('Warehouse does not belong to the selected project'), { status: 400 });
  }
  return { warehouseProjectId, shared };
}

/** Resolve effective project: explicit project wins only if it matches warehouse; else warehouse project. */
export async function resolveEffectiveProjectId(
  conn: PoolConnection,
  companyId: string,
  warehouseId: string,
  explicitProjectId: string | null
): Promise<string | null> {
  const { warehouseProjectId } = await assertWarehouseProjectMatch(conn, companyId, warehouseId, explicitProjectId);
  return explicitProjectId ?? warehouseProjectId ?? null;
}

/** Weighted average cost for a product (company-scoped) based on on-hand inventory value. */
export async function getWeightedAvgCost(
  conn: PoolConnection,
  companyId: string,
  productId: string
): Promise<number | null> {
  // Prefer inventory avg/cost columns when present; fall back to product cost.
  try {
    const [invRows] = await conn.query<RowDataPacket[]>(
      `SELECT SUM(COALESCE(availableQuantity,0)+COALESCE(reservedQuantity,0)+COALESCE(damagedQuantity,0)) AS qty,
              SUM((COALESCE(availableQuantity,0)+COALESCE(reservedQuantity,0)+COALESCE(damagedQuantity,0)) * COALESCE(unitCost, 0)) AS value
         FROM inventory WHERE companyId = ? AND productId = ? AND COALESCE(unitCost,0) > 0`,
      [companyId, productId]
    );
    const qty = Number(invRows[0]?.qty ?? 0);
    const value = Number(invRows[0]?.value ?? 0);
    if (qty > 0 && value > 0) return value / qty;
  } catch { /* column may not exist */ }
  try {
    const [prodRows] = await conn.query<RowDataPacket[]>(
      'SELECT costPrice, unitCost, price FROM products WHERE id = ? AND companyId = ? LIMIT 1',
      [productId, companyId]
    );
    const p = prodRows[0] as Record<string, unknown> | undefined;
    const cost = Number(p?.costPrice ?? p?.unitCost ?? p?.price ?? 0);
    if (Number.isFinite(cost) && cost > 0) return cost;
  } catch { /* ignore */ }
  return null;
}

export async function applyInventoryClassificationColumns(
  conn: PoolConnection,
  table: string,
  id: string,
  companyId: string,
  cls: InventoryClassification,
  extra: Record<string, unknown> = {}
): Promise<void> {
  const entries = Object.entries({ ...cls, ...extra }).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return;
  const sets = entries.map(([k]) => `${k} = ?`).join(', ');
  const params = [...entries.map(([, v]) => v ?? null), id, companyId];
  try {
    await conn.query(`UPDATE ${table} SET ${sets} WHERE id = ? AND companyId = ?`, params);
  } catch {
    // Older schemas may not have these columns yet; documented in required migrations.
  }
}
