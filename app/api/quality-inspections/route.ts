import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { validateInventoryClassification, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';

/**
 * Quality Inspection against a GRN. Records inspection partitions only -
 * stock was already posted by the GRN, so this never posts stock again.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['q.companyId = ?'];
    const params: (string | number)[] = [user.companyId];
    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('q.status = ?'); params.push(status); }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM quality_inspections q ${where}`, params);
    const rows = await d1Query(
      `SELECT q.*, g.docNo AS grnDocNo, g.mrnNo,
              (SELECT COUNT(*) FROM quality_inspection_items i WHERE i.inspectionId = q.id) AS itemCount
       FROM quality_inspections q LEFT JOIN grn_receipts g ON g.id = q.grnId
       ${where} ORDER BY q.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'add');

    const body = await request.json();
    const grnId = asId(body.grnId);
    if (!grnId) return NextResponse.json({ error: 'grnId is required' }, { status: 400 });
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 inspection lines' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      const [grnRows] = await conn.query<RowDataPacket[]>(
        'SELECT id, projectId, departmentId, workLocationId, costCentreId FROM grn_receipts WHERE id = ? AND companyId = ?',
        [grnId, user.companyId]
      );
      if (!grnRows[0]) throw Object.assign(new Error('Unknown GRN'), { status: 400 });
      const grn = grnRows[0] as Record<string, unknown>;

      // Explicit classification is validated; missing fields are inherited from the GRN.
      const explicit = await validateInventoryClassification(user.companyId, {
        projectId: asId(body.projectId),
        departmentId: asId(body.departmentId),
        workLocationId: asId(body.workLocationId),
        costCentreId: asId(body.costCentreId),
      });
      const classification = {
        projectId: explicit.projectId ?? (grn.projectId ? String(grn.projectId) : null),
        departmentId: explicit.departmentId ?? (grn.departmentId ? String(grn.departmentId) : null),
        workLocationId: explicit.workLocationId ?? (grn.workLocationId ? String(grn.workLocationId) : null),
        costCentreId: explicit.costCentreId ?? (grn.costCentreId ? String(grn.costCentreId) : null),
      };

      interface Line { grnItemId: string; productId: string; sampleQty: number | null; acceptedQty: number; rejectedQty: number; damagedQty: number; result: string | null; remarks: string | null }
      const lines: Line[] = [];
      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const grnItemId = asId(r.grnItemId);
        if (!grnItemId) throw Object.assign(new Error('Each line needs grnItemId'), { status: 400 });
        const [itemRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, productId, receivedQty FROM grn_items WHERE id = ? AND grnId = ?', [grnItemId, grnId]
        );
        const item = itemRows[0];
        if (!item) throw Object.assign(new Error('GRN line mismatch'), { status: 400 });
        const acceptedQty = asNonNegativeNumber(r.acceptedQty) ?? 0;
        const rejectedQty = asNonNegativeNumber(r.rejectedQty) ?? 0;
        const damagedQty = asNonNegativeNumber(r.damagedQty) ?? 0;
        if (acceptedQty + rejectedQty + damagedQty > Number(item.receivedQty) + 1e-9) {
          throw Object.assign(new Error('accepted + rejected + damaged cannot exceed received quantity'), { status: 400 });
        }
        lines.push({
          grnItemId, productId: item.productId,
          sampleQty: asNonNegativeNumber(r.sampleQty),
          acceptedQty, rejectedQty, damagedQty,
          result: asString(r.result, 20), remarks: asString(r.remarks, 500),
        });
      }

      const inspectionId = newId('qi');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'QI', fiscalYear: fiscalYearFor(), prefix: 'QI-',
      });
      await conn.query(
        `INSERT INTO quality_inspections (id, companyId, docNo, grnId, status, inspectorId, inspectorName, inspectedAt, remarks, createdBy, createdByName)
         VALUES (?, ?, ?, ?, 'DRAFT', ?, ?, NOW(), ?, ?, ?)`,
        [inspectionId, user.companyId, docNo, grnId, user.id, user.name, asString(body.remarks, 500), user.id, user.name]
      );
      await applyInventoryClassificationColumns(conn, 'quality_inspections', inspectionId, user.companyId, classification);
      for (const line of lines) {
        await conn.query(
          `INSERT INTO quality_inspection_items (id, inspectionId, grnItemId, productId, sampleQty, acceptedQty, rejectedQty, damagedQty, result, remarks)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('qii'), inspectionId, line.grnItemId, line.productId, line.sampleQty,
           line.acceptedQty, line.rejectedQty, line.damagedQty, line.result, line.remarks]
        );
      }

      return { id: inspectionId, docNo, lines: lines.length };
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
