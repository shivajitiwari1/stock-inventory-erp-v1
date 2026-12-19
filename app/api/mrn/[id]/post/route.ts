import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId, postStockEvent } from '@/services/stockService';

async function runPOST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'post');
    const { id } = await params;

    const body = await request.json();
    const action = asString(body.action, 20);
    if (!action || !['post', 'create_grn'].includes(action)) {
      return NextResponse.json({ error: 'action must be "post" or "create_grn"' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      const [mrnRows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM mrn_receipts WHERE id = ? AND companyId = ? FOR UPDATE',
        [id, user.companyId]
      );
      const mrn = mrnRows[0];
      if (!mrn) throw Object.assign(new Error('MRN not found'), { status: 404 });
      if (mrn.status !== 'DRAFT') throw Object.assign(new Error(`Cannot post MRN in ${mrn.status} status`), { status: 409 });

      const [items] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM mrn_items WHERE mrnId = ?', [id]
      );

      // Create GRN from MRN
      const grnId = newId('grn');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'GRN', fiscalYear: fiscalYearFor(), prefix: 'GRN-',
      });

      await conn.query(
        `INSERT INTO grn_receipts
           (id, companyId, docNo, mrnNo, mrnDate, billDate, storeEntryNo, projectName, projectAddress,
            poId, supplierId, supplierName, warehouseId, projectSite,
            gateEntryNo, challanNo, billNo, vehicleNo, receivedBy, inspectedBy, receiptDate, status, createdBy, remarks, postedBy, postedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?, ?, NOW())`,
        [grnId, user.companyId, docNo, mrn.docNo, mrn.mrnDate, mrn.billDate, mrn.storeEntryNo, mrn.projectName, mrn.projectAddress,
         mrn.poId, mrn.supplierId, mrn.supplierName, mrn.warehouseId, mrn.projectSite,
         mrn.gateEntryNo, mrn.challanNo, mrn.billNo, mrn.vehicleNo, mrn.receivedBy, mrn.inspectedBy, mrn.receiptDate, user.id, mrn.remarks, user.id]
      );

      // Copy items to GRN and post stock
      for (const item of items) {
        let orderedQty = 0;
        let previousReceivedQty = 0;
        if (item.poItemId) {
          const [poItemRows] = await conn.query<RowDataPacket[]>(
            'SELECT id, poId, orderedQty, receivedQty FROM purchase_order_items WHERE id = ?', [item.poItemId]
          );
          const poItem = poItemRows[0];
          if (poItem) {
            orderedQty = Number(poItem.orderedQty);
            previousReceivedQty = Number(poItem.receivedQty);
          }
        }
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ?', [item.productId]);
        const product = productRows[0];

        await conn.query(
          `INSERT INTO grn_items
             (id, grnId, poItemId, productId, productName, unit, orderedQty, previousReceivedQty,
              receivedQty, acceptedQty, rejectedQty, damagedQty, rate)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('grni'), grnId, item.poItemId, item.productId, product?.name ?? item.productName,
           product?.unitType ?? item.unit ?? 'PCS', orderedQty, previousReceivedQty,
           item.receivedQty, item.acceptedQty, item.rejectedQty, item.damagedQty, item.rate]
        );

        // Post stock for accepted quantity
        const acceptedQty = Number(item.acceptedQty) || 0;
        if (acceptedQty > 0) {
          await postStockEvent(conn, {
            companyId: user.companyId,
            productId: item.productId,
            warehouseId: mrn.warehouseId,
            bucket: 'AVAILABLE',
            qtyDelta: acceptedQty,
            sourceType: 'GRN',
            sourceId: grnId,
            sourceLineId: item.id,
            actorId: user.id,
            actorName: user.name,
            idempotencyScope: `GRN:${grnId}:${item.id}:POST`,
          });
        }

        // Update PO received qty if linked
        if (item.poItemId) {
          await conn.query(
            'UPDATE purchase_order_items SET receivedQty = receivedQty + ? WHERE id = ?',
            [acceptedQty, item.poItemId]
          );
        }
      }

      // Update MRN status
      await conn.query(
        `UPDATE mrn_receipts SET status = 'POSTED', postedBy = ?, postedAt = NOW() WHERE id = ?`,
        [user.id, id]
      );

      // Update PO status if linked
      if (mrn.poId) {
        const [poRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, status FROM purchase_orders WHERE id = ?', [mrn.poId]
        );
        const po = poRows[0];
        if (po && ['ISSUED', 'PARTIAL_RECEIVED'].includes(po.status)) {
          const [pendingItems] = await conn.query<RowDataPacket[]>(
            `SELECT COUNT(*) AS cnt FROM purchase_order_items WHERE poId = ? AND receivedQty < orderedQty`,
            [mrn.poId]
          );
          const newStatus = pendingItems[0]?.cnt > 0 ? 'PARTIAL_RECEIVED' : 'COMPLETED';
          await conn.query('UPDATE purchase_orders SET status = ? WHERE id = ?', [newStatus, mrn.poId]);
        }
      }

      return { mrnId: id, grnId, grnDocNo: docNo, itemsPosted: items.length };
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const POST=tenantHandler(runPOST)