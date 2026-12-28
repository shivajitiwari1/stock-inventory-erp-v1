import { d1Query } from '@/lib/d1';
import { withCapacity } from '@/lib/warehouseCapacity';

/** Return the same project/capacity read model as the warehouse list after a write. */
export async function readWarehouseSummary(companyId: string, warehouseId: string) {
  const [row] = await d1Query<Record<string, unknown>>(
    `SELECT w.*, p.name AS projectName, p.code AS projectCode
       FROM warehouses w
       LEFT JOIN projects p ON p.id = w.projectId AND p.companyId = w.companyId
      WHERE w.id = ? AND w.companyId = ?`,
    [warehouseId, companyId],
  );
  if (!row) return null;

  const [physical] = await d1Query<{ usage: number }>(
    `SELECT COALESCE(SUM(COALESCE(availableQuantity, 0) + COALESCE(reservedQuantity, 0) + COALESCE(damagedQuantity, 0)), 0) AS usage
       FROM inventory WHERE warehouseId = ? AND companyId = ?`,
    [warehouseId, companyId],
  );
  return withCapacity(row, Number(physical?.usage ?? 0));
}
