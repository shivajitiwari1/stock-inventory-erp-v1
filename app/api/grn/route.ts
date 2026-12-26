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
    requirePermission(user, 'grn', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['g.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('g.status = ?'); params.push(status); }
    const poId = asId(sp.get('poId'));
    if (poId) { conditions.push('g.poId = ?'); params.push(poId); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(g.docNo LIKE ? OR g.supplierName LIKE ? OR g.billNo LIKE ? OR g.challanNo LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    // Independent reads: avoid serial count + list round trips. Existing
    // attachment-count fallback remains isolated to the row query.
    const loadRows = () => d1Query(
      `SELECT g.*,
              (SELECT COUNT(*) FROM grn_items i WHERE i.grnId = g.id) AS itemCount,
              (SELECT COUNT(*) FROM receipt_attachments a WHERE a.grnId = g.id AND a.companyId = g.companyId) AS attachmentCount
       FROM grn_receipts g ${where} ORDER BY g.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    ).catch(() => d1Query(
      `SELECT g.*, (SELECT COUNT(*) FROM grn_items i WHERE i.grnId = g.id) AS itemCount, 0 AS attachmentCount
       FROM grn_receipts g ${where} ORDER BY g.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    ));
    const [[{ total }], rows] = await Promise.all([
      d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM grn_receipts g ${where}`, params),
      loadRows(),
    ]);
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Create a draft GRN with line items (stock is posted only via /post). */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'add');

    const body = await request.json();
    const warehouseId = asId(body.warehouseId);
    if (!warehouseId) return NextResponse.json({ error: 'warehouseId is required' }, { status: 400 });

    const poId = asId(body.poId);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 line items' }, { status: 400 });
    }

    interface GrnLine {
      poItemId: string | null; productId: string; receivedQty: number;
      acceptedQty: number; rejectedQty: number; damagedQty: number; rate: number;
    }
    const items: GrnLine[] = [];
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

    // A PO receipt must identify each source line, once. No unlinked or
    // duplicated lines may bypass its outstanding quantity.
    if (poId && items.some(item => !item.poItemId)) {
      return NextResponse.json({ error: 'Each GRN item must reference its purchase order line' }, { status: 400 });
    }
    if (!poId && items.some(item => item.poItemId)) {
      return NextResponse.json({ error: 'A purchase order is required for linked lines' }, { status: 400 });
    }
    const linked = items.flatMap(item => item.poItemId ? [item.poItemId] : []);
    if (new Set(linked).size !== linked.length) {
      return NextResponse.json({ error: 'Combine quantities into one GRN line per purchase order item' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      const grnId = newId('grn');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'GRN', fiscalYear: fiscalYearFor(), prefix: 'GRN-',
      });

      let supplierId: string | null = asId(body.supplierId);
      let supplierName: string | null = asString(body.supplierName, 255);
      let projectId: string | null = asId(body.projectId);
      let departmentId: string | null = asId(body.departmentId);
      let workLocationId: string | null = asId(body.workLocationId);
      let costCentreId: string | null = asId(body.costCentreId);
      if (poId) {
        const [poRows] = await conn.query<RowDataPacket[]>('SELECT id, supplierId, supplierName, warehouseId, status, projectId, departmentId, workLocationId, costCentreId FROM purchase_orders WHERE id = ? AND companyId = ?', [poId, user.companyId]);
        const po = poRows[0];
        if (!po) throw Object.assign(new Error('Unknown purchase order'), { status: 400 });
        if (!['ISSUED', 'PARTIAL_RECEIVED'].includes(po.status)) {
          throw Object.assign(new Error(`PO is not open for receipt (status ${po.status})`), { status: 409 });
        }
        if (po.warehouseId && String(po.warehouseId) !== warehouseId) {
          throw Object.assign(new Error('GRN warehouse must match the purchase order warehouse'), { status: 400 });
        }
        if (projectId && po.projectId && projectId !== String(po.projectId)) {
          throw Object.assign(new Error('GRN project must match the purchase order project'), { status: 400 });
        }
        supplierId = po.supplierId;
        supplierName = po.supplierName;
        // Classification is inherited from the PO; explicit GRN values win.
        if (po.projectId) projectId = String(po.projectId);
        departmentId = departmentId ?? (po.departmentId ? String(po.departmentId) : null);
        workLocationId = workLocationId ?? (po.workLocationId ? String(po.workLocationId) : null);
        costCentreId = costCentreId ?? (po.costCentreId ? String(po.costCentreId) : null);
      }
      if (projectId) {
        const [projRows] = await conn.query<RowDataPacket[]>('SELECT id FROM projects WHERE id = ? AND companyId = ?', [projectId, user.companyId]);
        if (!projRows[0]) throw Object.assign(new Error('Unknown project'), { status: 400 });
      }

       await conn.query(
        `INSERT INTO grn_receipts
           (id, companyId, docNo, mrnNo, mrnDate, billDate, storeEntryNo, projectName, projectAddress,
            poId, supplierId, supplierName, warehouseId, projectSite,
            gateEntryNo, challanNo, billNo, vehicleNo, receivedBy, inspectedBy, receiptDate, status, createdBy, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
        [grnId, user.companyId, docNo, null, asDateString(body.mrnDate), asDateString(body.billDate),
         asString(body.storeEntryNo, 50), asString(body.projectName, 150), asString(body.projectAddress, 1000),
         poId, supplierId, supplierName, warehouseId,
         asString(body.projectSite, 100), asString(body.gateEntryNo, 50), asString(body.challanNo, 50),
         asString(body.billNo, 50), asString(body.vehicleNo, 50), asString(body.receivedBy, 255),
         asString(body.inspectedBy, 255), asDateString(body.receiptDate), user.id, asString(body.remarks, 1000)]
      );
      if (projectId) {
        await conn.query('UPDATE grn_receipts SET projectId = ?, departmentId = ?, workLocationId = ?, costCentreId = ? WHERE id = ? AND companyId = ?', [projectId, departmentId, workLocationId, costCentreId, grnId, user.companyId]);
      }

      for (const item of items) {
        let orderedQty = 0;
        let previousReceivedQty = 0;
        if (item.poItemId) {
          const [poItemRows] = await conn.query<RowDataPacket[]>(
            'SELECT id, poId, productId, orderedQty, receivedQty, rate FROM purchase_order_items WHERE id = ?', [item.poItemId]
          );
          const poItem = poItemRows[0];
          if (!poItem || String(poItem.poId) !== poId || String(poItem.productId) !== item.productId) throw Object.assign(new Error('PO line or product mismatch'), { status: 400 });
          item.rate = Number(poItem.rate);
          orderedQty = Number(poItem.orderedQty);
          previousReceivedQty = Number(poItem.receivedQty);
          const remaining = orderedQty - previousReceivedQty;
          if (item.receivedQty > remaining + 1e-9) {
            throw Object.assign(new Error(`Received qty exceeds PO remaining qty (${remaining}) for ${poItem.id}`), { status: 409 });
          }
        }
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [item.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${item.productId}`), { status: 400 });

        await conn.query(
          `INSERT INTO grn_items
             (id, grnId, poItemId, productId, productName, unit, orderedQty, previousReceivedQty,
              receivedQty, acceptedQty, rejectedQty, damagedQty, rate)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('grni'), grnId, item.poItemId, item.productId, productRows[0].name,
           productRows[0].unitType ?? 'PCS', orderedQty, previousReceivedQty,
           item.receivedQty, item.acceptedQty, item.rejectedQty, item.damagedQty, item.rate]
        );
      }

      return { id: grnId, docNo };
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
