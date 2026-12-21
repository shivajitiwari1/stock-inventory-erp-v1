import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['m.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('m.status = ?'); params.push(status); }
    const poId = asId(sp.get('poId'));
    if (poId) { conditions.push('m.poId = ?'); params.push(poId); }
    const supplierId = asId(sp.get('supplierId'));
    if (supplierId) { conditions.push('m.supplierId = ?'); params.push(supplierId); }
    const warehouseId = asId(sp.get('warehouseId'));
    if (warehouseId) { conditions.push('m.warehouseId = ?'); params.push(warehouseId); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(m.docNo LIKE ? OR m.supplierName LIKE ? OR m.billNo LIKE ? OR m.challanNo LIKE ? OR m.gateEntryNo LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }
    const dateFrom = sp.get('dateFrom');
    if (dateFrom) { conditions.push('m.receiptDate >= ?'); params.push(dateFrom); }
    const dateTo = sp.get('dateTo');
    if (dateTo) { conditions.push('m.receiptDate <= ?'); params.push(dateTo); }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM mrn_receipts m ${where}`, params);
    console.log('MRN List - total query result:', total);
    let rows;
    try {
      rows = await d1Query(
        `SELECT m.*, 
                (SELECT COUNT(*) FROM mrn_items i WHERE i.mrnId = m.id) AS itemCount,
                (SELECT COUNT(*) FROM mrn_documents d WHERE d.mrnId = m.id) AS docCount,
                (SELECT COUNT(*) FROM receipt_attachments a WHERE a.grnId = m.id AND a.companyId = m.companyId) AS attachmentCount
         FROM mrn_receipts m ${where} ORDER BY m.createdAt DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset]
      );
    } catch {
      rows = await d1Query(
        `SELECT m.*, 
                (SELECT COUNT(*) FROM mrn_items i WHERE i.mrnId = m.id) AS itemCount,
                (SELECT COUNT(*) FROM mrn_documents d WHERE d.mrnId = m.id) AS docCount,
                0 AS attachmentCount
         FROM mrn_receipts m ${where} ORDER BY m.createdAt DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset]
      );
    }
    console.log('MRN List - rows query result:', rows.length);
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Create a draft MRN with line items. Stock is NOT posted at this stage. */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'add');

    const body = await request.json();
    const warehouseId = asId(body.warehouseId);
    if (!warehouseId) return NextResponse.json({ error: 'warehouseId is required' }, { status: 400 });

    const poId = asId(body.poId);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 line items' }, { status: 400 });
    }

    interface MrnLine {
      poItemId: string | null;
      productId: string;
      receivedQty: number;
      acceptedQty: number;
      rejectedQty: number;
      damagedQty: number;
      rate: number;
    }
    const items: MrnLine[] = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const receivedQty = asNonNegativeNumber(r.receivedQty);
      const acceptedQty = asNonNegativeNumber(r.acceptedQty) ?? 0;
      const rejectedQty = asNonNegativeNumber(r.rejectedQty) ?? 0;
      const damagedQty = asNonNegativeNumber(r.damagedQty) ?? 0;
      const rate = asNonNegativeNumber(r.rate) ?? 0;
      const poItemId = r.poItemId === undefined ? null : asId(r.poItemId);
      if (!productId || receivedQty === null || receivedQty <= 0) {
        return NextResponse.json({ error: 'Each item needs productId and positive receivedQty' }, { status: 400 });
      }
      if (acceptedQty + rejectedQty + damagedQty > receivedQty + 1e-9) {
        return NextResponse.json({ error: 'accepted + rejected + damaged cannot exceed received' }, { status: 400 });
      }
      items.push({ poItemId, productId, receivedQty, acceptedQty, rejectedQty, damagedQty, rate });
    }

    const result = await withTransaction(async (conn) => {
      const mrnId = newId('mrn');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'MRN', fiscalYear: fiscalYearFor(), prefix: 'MRN-',
      });

      let supplierId: string | null = asId(body.supplierId);
      let supplierName: string | null = asString(body.supplierName, 255);
      if (poId) {
        const [poRows] = await conn.query<RowDataPacket[]>('SELECT id, supplierId, supplierName, warehouseId, status FROM purchase_orders WHERE id = ? AND companyId = ?', [poId, user.companyId]);
        const po = poRows[0];
        if (!po) throw Object.assign(new Error('Unknown purchase order'), { status: 400 });
        if (!['ISSUED', 'PARTIAL_RECEIVED'].includes(po.status)) {
          throw Object.assign(new Error(`PO is not open for receipt (status ${po.status})`), { status: 409 });
        }
        supplierId = po.supplierId;
        supplierName = po.supplierName;
      }

      await conn.query(
        `INSERT INTO mrn_receipts
           (id, companyId, docNo, poId, supplierId, supplierName, warehouseId, projectSite,
            gateEntryNo, challanNo, billNo, vehicleNo, receivedBy, inspectedBy, receiptDate,
            mrnDate, billDate, storeEntryNo, projectName, projectAddress, status, createdBy, remarks)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
        [mrnId, user.companyId, docNo, poId, supplierId, supplierName, warehouseId,
         asString(body.projectSite, 100), asString(body.gateEntryNo, 50), asString(body.challanNo, 50),
         asString(body.billNo, 50), asString(body.vehicleNo, 50), asString(body.receivedBy, 255),
         asString(body.inspectedBy, 255), asDateString(body.receiptDate),
         asDateString(body.mrnDate), asDateString(body.billDate), asString(body.storeEntryNo, 50),
         asString(body.projectName, 150), asString(body.projectAddress, 1000), user.id, asString(body.remarks, 1000)]
      );

      for (const item of items) {
        let orderedQty = 0;
        let previousReceivedQty = 0;
        if (item.poItemId) {
          const [poItemRows] = await conn.query<RowDataPacket[]>(
            'SELECT id, poId, orderedQty, receivedQty FROM purchase_order_items WHERE id = ?', [item.poItemId]
          );
          const poItem = poItemRows[0];
          if (!poItem || poItem.poId !== poId) throw Object.assign(new Error('PO line mismatch'), { status: 400 });
          orderedQty = Number(poItem.orderedQty);
          previousReceivedQty = Number(poItem.receivedQty);
        }
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ?', [item.productId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${item.productId}`), { status: 400 });

        await conn.query(
          `INSERT INTO mrn_items
             (id, mrnId, poItemId, productId, productName, unit, orderedQty, previousReceivedQty,
              receivedQty, acceptedQty, rejectedQty, damagedQty, rate, qualityStatus)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
          [newId('mrni'), mrnId, item.poItemId, item.productId, productRows[0].name,
           productRows[0].unitType ?? 'PCS', orderedQty, previousReceivedQty,
           item.receivedQty, item.acceptedQty, item.rejectedQty, item.damagedQty, item.rate]
        );
      }

      return { id: mrnId, docNo };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)