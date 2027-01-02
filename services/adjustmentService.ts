import type { PoolConnection, RowDataPacket } from '@/lib/sql-types';
import { postStockEvent } from '@/services/stockService';
import { getWeightedAvgCost } from '@/lib/inventoryClassification';

type Bucket = 'AVAILABLE' | 'RESERVED' | 'DAMAGED' | 'LOST';

/**
 * Applies the outcome of an adjustment / scrap approval. Stock moves only here,
 * in the approver's transaction, so a shortage leaves the request pending.
 */
export async function settleAdjustment(
  conn: PoolConnection,
  input: { companyId: string; adjustmentId: string; outcome: 'APPROVED' | 'REJECTED'; actor: { id: string; name: string }; snapshot: unknown },
): Promise<void> {
  const { companyId, adjustmentId, actor } = input;
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT id, adjustmentType, status, projectId FROM stock_adjustments WHERE id = ? AND companyId = ? FOR UPDATE', [adjustmentId, companyId]);
  const doc = rows[0];
  if (!doc) throw Object.assign(new Error('Adjustment not found'), { status: 404 });
  if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Adjustment is not awaiting approval'), { status: 409 });

  if (input.outcome === 'APPROVED') {
    // Bins are not a column on the lines; they travel with the approval request.
    const snapshot = (typeof input.snapshot === 'string' ? JSON.parse(input.snapshot) : input.snapshot) as { bins?: Record<string, string> } | null;
    const [items] = await conn.query<RowDataPacket[]>(
      'SELECT id, productId, warehouseId, bucket, qtyDelta FROM stock_adjustment_items WHERE adjustmentId = ? ORDER BY qtyDelta, id', [adjustmentId]);
    for (const item of items) {
      await postStockEvent(conn, {
        companyId, productId: String(item.productId), warehouseId: String(item.warehouseId),
        bucket: item.bucket as Bucket, qtyDelta: Number(item.qtyDelta),
        unitCost: await getWeightedAvgCost(conn, companyId, String(item.productId)),
        sourceType: doc.adjustmentType, sourceId: adjustmentId, sourceLineId: String(item.id),
        actorId: actor.id, actorName: actor.name,
        projectId: doc.projectId ?? null, binId: snapshot?.bins?.[String(item.id)] ?? null,
        idempotencyScope: `ADJ:${adjustmentId}:${item.id}`,
      });
    }
  }
  await conn.query('UPDATE stock_adjustments SET status = ? WHERE id = ? AND companyId = ?',
    [input.outcome === 'APPROVED' ? 'POSTED' : 'REJECTED', adjustmentId, companyId]);
}
