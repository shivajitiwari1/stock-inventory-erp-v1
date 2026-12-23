import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, withTransaction } from '@/lib/d1';
import { RowDataPacket } from '@/lib/sql-types';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { newId } from '@/services/stockService';

/**
 * Bin-to-bin transfer: moves stock between bins of the SAME warehouse.
 * Warehouse totals (inventory) stay unchanged; only bin balances move, and
 * both ledger legs are written with bin attribution.
 */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const fromBinId = String(body.fromBinId ?? '');
    const toBinId = String(body.toBinId ?? '');
    const productId = String(body.productId ?? '');
    const quantity = Number(body.quantity);
    if (!fromBinId || !toBinId || !productId) return NextResponse.json({ error: 'Source bin, destination bin and product are required' }, { status: 400 });
    if (fromBinId === toBinId) return NextResponse.json({ error: 'Source and destination bins must differ' }, { status: 400 });
    if (!Number.isInteger(quantity) || quantity <= 0) return NextResponse.json({ error: 'Quantity must be a positive whole number' }, { status: 400 });

    const now = new Date().toISOString();
    const result = await withTransaction(async (conn) => {
      const [binRows] = await conn.query<RowDataPacket[]>(
        'SELECT id, warehouseId, binType, status FROM bins WHERE id IN (?, ?) AND companyId = ?',
        [fromBinId, toBinId, user.companyId]
      );
      if (binRows.length !== 2) throw Object.assign(new Error('Unknown bin for this company'), { status: 400 });
      const from = binRows.find((b) => String(b.id) === fromBinId);
      const to = binRows.find((b) => String(b.id) === toBinId);
      if (String(from?.warehouseId ?? '') !== String(to?.warehouseId ?? '')) {
        throw Object.assign(new Error('Source and destination bins must belong to the same warehouse'), { status: 400 });
      }
      if (!from?.warehouseId) throw Object.assign(new Error('Both bins must be assigned to a warehouse'), { status: 400 });

      const [wh] = await conn.query<RowDataPacket[]>(
        'SELECT id, binTracking FROM warehouses WHERE id = ? AND companyId = ?',
        [from.warehouseId, user.companyId]
      );
      if (!wh.length) throw Object.assign(new Error('Unknown warehouse for this company'), { status: 400 });
      if (Number(wh[0].binTracking) !== 1) throw Object.assign(new Error('Bin tracking is not enabled for this warehouse'), { status: 409 });

      const [prod] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE id = ? AND companyId = ?', [productId, user.companyId]);
      if (!prod.length) throw Object.assign(new Error('Unknown product for this company'), { status: 400 });

      // Ensure the destination balance row exists, then lock both rows.
      await conn.query(
        `INSERT INTO bin_stock (id, companyId, binId, productId, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, totalQuantity, lastUpdated)
         VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, ?) ON CONFLICT (binId, productId) DO NOTHING`,
        [newId('bs'), user.companyId, toBinId, productId, now]
      );
      const [balances] = await conn.query<RowDataPacket[]>(
        'SELECT binId, availableQuantity FROM bin_stock WHERE binId IN (?, ?) AND productId = ? FOR UPDATE',
        [fromBinId, toBinId, productId]
      );
      const source = balances.find((b) => String(b.binId) === fromBinId);
      const available = Number(source?.availableQuantity ?? 0);
      if (available < quantity) {
        throw Object.assign(new Error(`Insufficient available stock in source bin (have ${available}, need ${quantity})`), { status: 409 });
      }

      await conn.query(
        'UPDATE bin_stock SET availableQuantity = availableQuantity - ?, totalQuantity = totalQuantity - ?, lastUpdated = ? WHERE binId = ? AND productId = ?',
        [quantity, quantity, now, fromBinId, productId]
      );
      await conn.query(
        'UPDATE bin_stock SET availableQuantity = availableQuantity + ?, totalQuantity = totalQuantity + ?, lastUpdated = ? WHERE binId = ? AND productId = ?',
        [quantity, quantity, now, toBinId, productId]
      );

      const transferId = newId('btf');
      for (const [binId, delta] of [[fromBinId, -quantity], [toBinId, quantity]] as const) {
        await conn.query(
          `INSERT INTO stock_ledger (id, companyId, productId, warehouseId, binId, bucket, qtyDelta, sourceType, sourceId, event, actorId, actorName)
           VALUES (?, ?, ?, ?, ?, 'AVAILABLE', ?, 'BIN_TRANSFER', ?, 'POST', ?, ?)`,
          [newId('led'), user.companyId, productId, from.warehouseId, binId, delta, transferId, user.id, user.name ?? null]
        );
      }
      return { transferId, fromBinId, toBinId, productId, quantity };
    });

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'UPDATE', entityType: 'bin', entityId: fromBinId, details: `Bin transfer ${quantity} → ${toBinId}`, userId, userName, ipAddress: getClientIp(request) });
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return handleApiError(error);
  }
}

/**
 * GET - reconciliation of bin balances against warehouse inventory totals,
 * or the product balances of one bin (?binId=...).
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const binId = request.nextUrl.searchParams.get('binId');

    if (binId) {
      const rows = await d1Query<Record<string, unknown>>(
        `SELECT bs.*, p.name AS productName, p.sku AS sku, p.unitType AS unitType
           FROM bin_stock bs LEFT JOIN products p ON p.id = bs.productId
          WHERE bs.binId = ? AND bs.companyId = ? ORDER BY p.name`,
        [binId, user.companyId]
      );
      return NextResponse.json(rows);
    }

    const rows = await d1Query<Record<string, unknown>>(
      `SELECT w.id AS warehouseId, w.name AS warehouseName, w.binTracking,
              COALESCE(inv.total, 0) AS inventoryTotal,
              COALESCE(bn.total, 0) AS binTotal
         FROM warehouses w
         LEFT JOIN (SELECT warehouseId, SUM(totalQuantity) AS total FROM inventory WHERE companyId = ? GROUP BY warehouseId) inv ON inv.warehouseId = w.id
         LEFT JOIN (SELECT b.warehouseId, SUM(bs.totalQuantity) AS total FROM bin_stock bs JOIN bins b ON b.id = bs.binId WHERE bs.companyId = ? GROUP BY b.warehouseId) bn ON bn.warehouseId = w.id
        WHERE w.companyId = ? AND (w.binTracking = 1 OR COALESCE(bn.total, 0) <> 0)
        ORDER BY w.name`,
      [user.companyId, user.companyId, user.companyId]
    );
    return NextResponse.json(rows.map((r) => ({
      ...r,
      difference: Number(r.inventoryTotal ?? 0) - Number(r.binTotal ?? 0),
      reconciled: Number(r.inventoryTotal ?? 0) === Number(r.binTotal ?? 0),
    })));
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
