import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { postStockEvent, newId } from '@/services/stockService';

async function runGET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'view');
    const { id } = await params;

    const [header] = await d1Query(
      `SELECT g.*, w.name AS warehouseName, p.docNo AS poDocNo
       FROM grn_receipts g
       LEFT JOIN warehouses w ON w.id = g.warehouseId AND w.companyId = g.companyId
       LEFT JOIN purchase_orders p ON p.id = g.poId AND p.companyId = g.companyId
       WHERE g.id = ? AND g.companyId = ?`,
      [id, user.companyId]
    );
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const [company] = await d1Query(
      'SELECT name, legalName, address, city, state, pincode, gstin, phone, email FROM companies WHERE id = ?',
      [user.companyId]
    );
    const items = await d1Query('SELECT * FROM grn_items WHERE grnId = ? ORDER BY id', [id]);
    return NextResponse.json({ ...(header as object), company: company ?? null, items });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * Actions: { action: 'post' } posts accepted/damaged quantities atomically:
 * stock ledger + inventory + PO counters + GRN status + audit in ONE transaction.
 * The status row lock makes double posting impossible (concurrent or repeated).
 */
async function runPOST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'approve');
    const { id } = await params;
    const body = await request.json();
    const action = asString(body.action, 20);

    if (action !== 'post') {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM grn_receipts WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]
      );
      const grn = rows[0];
      if (!grn) throw Object.assign(new Error('Not found'), { status: 404 });
      if (grn.status !== 'DRAFT') {
        throw Object.assign(new Error(`GRN already ${grn.status}`), { status: 409 });
      }

      const [items] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM grn_items WHERE grnId = ? ORDER BY id', [id]
      );
      if (!items.length) throw Object.assign(new Error('GRN has no lines'), { status: 400 });

      // Lock PO lines in deterministic order and validate outstanding quantities.
      const poLines = items.filter((i) => i.poItemId).sort((a, b) => String(a.poItemId).localeCompare(String(b.poItemId)));
      for (const line of poLines) {
        const [poRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, poId, orderedQty, receivedQty FROM purchase_order_items WHERE id = ? FOR UPDATE',
          [line.poItemId]
        );
        const poItem = poRows[0];
        if (!poItem || poItem.poId !== grn.poId) {
          throw Object.assign(new Error('PO line mismatch'), { status: 400 });
        }
        const outstanding = Number(poItem.orderedQty) - Number(poItem.receivedQty);
        if (Number(line.receivedQty) > outstanding + 1e-9) {
          throw Object.assign(
            new Error(`Over-receipt on line ${line.id}: outstanding ${outstanding}, received ${line.receivedQty}`),
            { status: 409 }
          );
        }
      }

      // Stock postings (one transaction, idempotent per line/bucket).
      for (const line of items) {
        const accepted = Number(line.acceptedQty);
        const damaged = Number(line.damagedQty);
        const common = {
          companyId: user.companyId, productId: line.productId, warehouseId: grn.warehouseId,
          sourceType: 'GRN', sourceId: id, sourceLineId: line.id,
          unitCost: Number(line.rate), actorId: user.id, actorName: user.name,
        };
        if (accepted > 0) {
          await postStockEvent(conn, { ...common, bucket: 'AVAILABLE', qtyDelta: accepted, idempotencyScope: `GRN:${id}:${line.id}:ACCEPT` });
        }
        if (damaged > 0) {
          await postStockEvent(conn, { ...common, bucket: 'DAMAGED', qtyDelta: damaged, idempotencyScope: `GRN:${id}:${line.id}:DAMAGED` });
        }
      }

      // PO counters
      for (const line of poLines) {
        await conn.query(
          `UPDATE purchase_order_items
           SET receivedQty = receivedQty + ?, acceptedQty = acceptedQty + ?, rejectedQty = rejectedQty + ?
           WHERE id = ?`,
          [Number(line.receivedQty), Number(line.acceptedQty), Number(line.rejectedQty), line.poItemId]
        );
      }

      if (grn.poId) {
        const [open] = await conn.query<RowDataPacket[]>(
          'SELECT COUNT(*) AS cnt FROM purchase_order_items WHERE poId = ? AND receivedQty < orderedQty',
          [grn.poId]
        );
        const newPoStatus = Number(open[0].cnt) === 0 ? 'RECEIVED' : 'PARTIAL_RECEIVED';
        await conn.query('UPDATE purchase_orders SET status = ? WHERE id = ?', [newPoStatus, grn.poId]);
      }

      await conn.query(
        `UPDATE grn_receipts SET status = 'POSTED', postedBy = ?, postedAt = NOW() WHERE id = ?`,
        [user.id, id]
      );

      // Audit entry in the same transaction.
      await conn.query(
        `INSERT INTO audit_logs (id, companyId, action, entityType, entityId, userId, userName, changes, timestamp, details)
         VALUES (?, ?, 'POST', 'GRN', ?, ?, ?, ?, ?, ?)`,
        [newId('aud'), user.companyId, id, user.id, user.name, JSON.stringify({ status: { from: 'DRAFT', to: 'POSTED' } }),
         new Date().toISOString(), `GRN posted with ${items.length} line(s)`]
      );

      return { status: 'POSTED', lines: items.length };
    });

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
