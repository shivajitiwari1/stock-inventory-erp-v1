import type { PoolConnection, RowDataPacket } from './sql-types';

/** Older records may already exceed the BOQ. Never convert those measurements to a payable. */
export async function checkMeasurementLimit(conn: PoolConnection, companyId: string, woId: string) {
  const [over] = await conn.query<RowDataPacket[]>(
    `SELECT i.id FROM work_order_items i
       JOIN work_order_measurements m ON m.woItemId = i.id AND m.woId = i.woId AND m.companyId = i.companyId
      WHERE i.companyId = ? AND i.woId = ? AND m.status = 'VERIFIED'
      GROUP BY i.id, i.quantity HAVING SUM(m.measuredQuantity) > i.quantity LIMIT 1`,
    [companyId, woId]
  );
  if (over.length) throw Object.assign(new Error('Verified measurements exceed the work order BOQ quantity. Review the measurements before billing.'), { status: 409 });
}
