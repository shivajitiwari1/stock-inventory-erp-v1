import type {PoolConnection} from '@/lib/sql-types';
import {postStockEvent} from '@/services/stockService';
export async function applyInventory(
  conn: PoolConnection,
  opts: {
    companyId: string;
    actorId?: string | null;
    actorName?: string | null;
    productId: string;
    fromWhId: string;
    toWhId: string;
    qty: number;
    direction: 1 | -1; // 1 = apply (COMPLETED), -1 = reverse
    ref: string;
    nonce?: string;
  }
): Promise<void> {
  const { companyId, productId, fromWhId, toWhId, qty, direction, ref } = opts;
  if (!productId || !fromWhId || !toWhId || fromWhId === toWhId || !(qty > 0)) return;

  const common = {
    companyId,
    productId,
    sourceId: ref,
    actorId: opts.actorId ?? null,
    actorName: opts.actorName ?? null,
  };
  const n = opts.nonce ?? '1';

  if (direction === 1) {
    await postStockEvent(conn, { ...common, warehouseId: fromWhId, bucket: 'AVAILABLE', qtyDelta: -qty, sourceType: 'STN-OUT', idempotencyScope: `STN:${ref}:OUT:${n}` });
    await postStockEvent(conn, { ...common, warehouseId: toWhId, bucket: 'AVAILABLE', qtyDelta: qty, sourceType: 'STN-IN', idempotencyScope: `STN:${ref}:IN:${n}` });
  } else {
    await postStockEvent(conn, { ...common, warehouseId: toWhId, bucket: 'AVAILABLE', qtyDelta: -qty, sourceType: 'STN-REV-OUT', idempotencyScope: `STN:${ref}:REV-OUT:${n}` });
    await postStockEvent(conn, { ...common, warehouseId: fromWhId, bucket: 'AVAILABLE', qtyDelta: qty, sourceType: 'STN-REV-IN', idempotencyScope: `STN:${ref}:REV-IN:${n}` });
  }
}

