import type {PoolConnection, RowDataPacket} from '@/lib/sql-types';
import {postStockEvent} from '@/services/stockService';

export type TransferRef = {
  companyId: string;
  actorId?: string | null;
  actorName?: string | null;
  productId: string;
  fromWhId: string;
  toWhId: string;
  qty: number;
  ref: string;
  nonce?: string;
  binId?: string | null;      // source bin (dispatch)
  toBinId?: string | null;    // destination bin (receipt)
};

/**
 * Legacy atomic post (COMPLETED straight from PENDING/APPROVED, or tests that
 * move a transfer in one step). Moves source AVAILABLE out and destination
 * AVAILABLE in under idempotency scopes scoped to the transfer reference.
 */
export async function applyInventory(
  conn: PoolConnection,
  opts: TransferRef & { direction: 1 | -1 }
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
    await postStockEvent(conn, { ...common, warehouseId: fromWhId, bucket: 'AVAILABLE', qtyDelta: -qty, sourceType: 'STN-OUT', binId: opts.binId ?? null, idempotencyScope: `STN:${ref}:OUT:${n}` });
    await postStockEvent(conn, { ...common, warehouseId: toWhId, bucket: 'AVAILABLE', qtyDelta: qty, sourceType: 'STN-IN', binId: opts.toBinId ?? null, idempotencyScope: `STN:${ref}:IN:${n}` });
  } else {
    await postStockEvent(conn, { ...common, warehouseId: toWhId, bucket: 'AVAILABLE', qtyDelta: -qty, sourceType: 'STN-REV-OUT', binId: opts.toBinId ?? null, idempotencyScope: `STN:${ref}:REV-OUT:${n}` });
    await postStockEvent(conn, { ...common, warehouseId: fromWhId, bucket: 'AVAILABLE', qtyDelta: qty, sourceType: 'STN-REV-IN', binId: opts.binId ?? null, idempotencyScope: `STN:${ref}:REV-IN:${n}` });
  }
}

/** Net quantity already posted for a transfer from the immutable ledger. */
export async function postedTransferState(
  conn: PoolConnection,
  companyId: string,
  ref: string
): Promise<{ outPosted: number; inPosted: number }> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT sourceType, COALESCE(SUM(qtyDelta), 0) AS total
     FROM stock_ledger
     WHERE companyId = ? AND sourceId = ? AND sourceType IN ('STN-OUT', 'STN-IN', 'STN-REV-OUT', 'STN-REV-IN')
     GROUP BY sourceType`,
    [companyId, ref]
  );
  let outPosted = 0;
  let inPosted = 0;
  for (const r of rows) {
    const n = Number(r.total ?? 0);
    if (r.sourceType === 'STN-OUT') outPosted += -n; // stored as negative
    if (r.sourceType === 'STN-IN') inPosted += n;
    if (r.sourceType === 'STN-REV-OUT') inPosted += -n;
    if (r.sourceType === 'STN-REV-IN') outPosted += n;
  }
  return { outPosted, inPosted };
}

/** Dispatch stage: stock leaves the source warehouse and is held in transit. */
export async function postTransferDispatch(
  conn: PoolConnection,
  opts: TransferRef
): Promise<void> {
  const { companyId, productId, fromWhId, qty, ref } = opts;
  if (!productId || !fromWhId || !(qty > 0)) return;
  await postStockEvent(conn, {
    companyId,
    productId,
    warehouseId: fromWhId,
    bucket: 'AVAILABLE',
    qtyDelta: -qty,
    sourceType: 'STN-OUT',
    sourceId: ref,
    binId: opts.binId ?? null,
    idempotencyScope: `STN:${ref}:OUT:DISPATCH`,
    actorId: opts.actorId ?? null,
    actorName: opts.actorName ?? null,
  });
}

/** Receipt stage (full or partial): stock arrives at the destination warehouse. */
export async function postTransferReceipt(
  conn: PoolConnection,
  opts: TransferRef & { receiptSeq: number }
): Promise<void> {
  const { companyId, productId, toWhId, qty, ref, receiptSeq } = opts;
  if (!productId || !toWhId || !(qty > 0)) return;
  await postStockEvent(conn, {
    companyId,
    productId,
    warehouseId: toWhId,
    bucket: 'AVAILABLE',
    qtyDelta: qty,
    sourceType: 'STN-IN',
    sourceId: ref,
    binId: opts.toBinId ?? null,
    idempotencyScope: `STN:${ref}:IN:${receiptSeq}`,
    actorId: opts.actorId ?? null,
    actorName: opts.actorName ?? null,
  });
}

/**
 * Reversal: restore every posted physical movement for the transfer from the
 * ledger (unreceived balance back to source, received balance back from
 * destination). Idempotent through the supplied nonce.
 */
export async function reverseTransferPosting(
  conn: PoolConnection,
  opts: TransferRef & { reverseSeq: string }
): Promise<{ reversedOut: number; reversedIn: number }> {
  const state = await postedTransferState(conn, opts.companyId, opts.ref);
  const { companyId, productId, fromWhId, toWhId, ref, reverseSeq } = opts;
  const common = {
    companyId,
    productId,
    sourceId: ref,
    actorId: opts.actorId ?? null,
    actorName: opts.actorName ?? null,
  };
  let reversedIn = 0;
  if (state.inPosted > 0 && productId && toWhId) {
    await postStockEvent(conn, {
      ...common,
      warehouseId: toWhId,
      bucket: 'AVAILABLE',
      qtyDelta: -state.inPosted,
      sourceType: 'STN-REV-OUT',
      binId: opts.toBinId ?? null,
      idempotencyScope: `STN:${ref}:REV-OUT:${reverseSeq}`,
    });
    reversedIn = state.inPosted;
  }
  // Every posted OUT quantity (received or not) ultimately returns to source
  // when the transfer is reversed: received stock comes back from destination
  // and unreceived in-transit stock is re-credited to source.
  const toSource = state.outPosted;
  if (toSource > 0 && productId && fromWhId) {
    await postStockEvent(conn, {
      ...common,
      warehouseId: fromWhId,
      bucket: 'AVAILABLE',
      qtyDelta: toSource,
      sourceType: 'STN-REV-IN',
      binId: opts.binId ?? null,
      idempotencyScope: `STN:${ref}:REV-IN:${reverseSeq}`,
    });
  }
  return { reversedOut: toSource, reversedIn };
}
