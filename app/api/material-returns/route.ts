import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { postStockEvent, newId } from '@/services/stockService';
import { validateInventoryClassification, resolveEffectiveProjectId, getWeightedAvgCost, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';

const CONDITION_BUCKETS: Record<string, 'AVAILABLE' | 'DAMAGED' | 'LOST'> = {
  USABLE: 'AVAILABLE',
  DAMAGED: 'DAMAGED',
  SCRAP: 'LOST',
};

/**
 * Material Return Note (MRTN): material comes back from site/contractor into
 * the warehouse. When linked to a Stock Issue, returned quantities can never
 * exceed what was issued. Usable -> AVAILABLE, Damaged -> DAMAGED, Scrap -> LOST.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['r.companyId = ?'];
    const params: (string | number)[] = [user.companyId];
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(r.docNo LIKE ? OR r.projectSite LIKE ? OR r.returnedBy LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM material_returns r ${where}`, params);
    const rows = await d1Query(
      `SELECT r.*, (SELECT COUNT(*) FROM material_return_items i WHERE i.returnId = r.id) AS itemCount
       FROM material_returns r ${where} ORDER BY r.createdAt DESC LIMIT ? OFFSET ?`,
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
    requirePermission(user, 'stock-issues', 'add');

    const body = await request.json();
    const issueId = asId(body.issueId);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 50) {
      return NextResponse.json({ error: 'Provide 1-50 line items' }, { status: 400 });
    }

    interface Line { productId: string; warehouseId: string; quantity: number; conditionState: string; remarks: string | null; binId: string | null }
    const lines: Line[] = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const warehouseId = asId(r.warehouseId);
      const quantity = asPositiveNumber(r.quantity);
      const conditionState = (asString(r.conditionState, 20) ?? 'USABLE').toUpperCase();
      if (!productId || !warehouseId || !quantity) {
        return NextResponse.json({ error: 'Each item needs productId, warehouseId and positive quantity' }, { status: 400 });
      }
      if (!CONDITION_BUCKETS[conditionState]) {
        return NextResponse.json({ error: 'conditionState must be USABLE, DAMAGED or SCRAP' }, { status: 400 });
      }
      lines.push({ productId, warehouseId, quantity, conditionState, remarks: asString(r.remarks, 500), binId: asId(r.binId) });
    }

    const requestedClassification = await validateInventoryClassification(user.companyId, {
      projectId: asId(body.projectId),
      departmentId: asId(body.departmentId),
      workLocationId: asId(body.workLocationId),
      costCentreId: asId(body.costCentreId),
    });

    const result = await withTransaction(async (conn) => {
      let issue: RowDataPacket | undefined;
      let inherited = requestedClassification;
      if (issueId) {
        const [issueRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, productId, quantity, returnedQty, status, warehouseId, projectId, departmentId, workLocationId, costCentreId FROM stock_issues WHERE id = ? AND companyId = ? FOR UPDATE', [issueId, user.companyId]
        );
        issue = issueRows[0];
        if (!issue) throw Object.assign(new Error('Unknown stock issue'), { status: 400 });
        if (!['Issued', 'Partially Returned'].includes(String(issue.status))) throw Object.assign(new Error('Linked material issue is not eligible for return'), { status: 409 });
        if (lines.some(line => !Number.isInteger(line.quantity))) throw Object.assign(new Error('A return linked to this material issue requires whole-number quantities'), { status: 400 });
        const returnTotal = lines.reduce((s, l) => l.productId === issue!.productId ? s + l.quantity : s, 0);
        if (lines.some((l) => l.productId !== issue!.productId)) {
          throw Object.assign(new Error('Return lines must match the linked issue product'), { status: 400 });
        }
        const eligible = Number(issue.quantity) - Number(issue.returnedQty ?? 0);
        if (returnTotal > eligible + 1e-9) {
          throw Object.assign(new Error(`Return exceeds eligible quantity (${eligible})`), { status: 409 });
        }
        // Inherit the issue's classification for every field not explicitly provided.
        for (const field of ['projectId', 'departmentId', 'workLocationId', 'costCentreId'] as const) {
          const value = issue[field];
          if (!inherited[field] && value) inherited = { ...inherited, [field]: String(value) };
        }
      }

      const returnId = newId('mrtn');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'MRTN', fiscalYear: fiscalYearFor(), prefix: 'MRTN-',
      });

      const effectiveProjectId = await resolveEffectiveProjectId(conn, user.companyId, lines[0].warehouseId, inherited.projectId);

      await conn.query(
        `INSERT INTO material_returns (id, companyId, docNo, issueId, projectSite, returnedBy, receivedBy, returnDate, status, remarks, createdBy, createdByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?, ?)`,
        [returnId, user.companyId, docNo, issueId, asString(body.projectSite, 100), asString(body.returnedBy, 255),
         asString(body.receivedBy, 255), asDateString(body.returnDate), asString(body.remarks, 500), user.id, user.name]
      );

      let lineNo = 0;
      for (const line of lines) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [line.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${line.productId}`), { status: 400 });
        const [whRows] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [line.warehouseId, user.companyId]);
        if (!whRows[0]) throw Object.assign(new Error(`Unknown warehouse: ${line.warehouseId}`), { status: 400 });

        lineNo += 1;
        const itemId = newId('mrtni');
        await postStockEvent(conn, {
          companyId: user.companyId, productId: line.productId, warehouseId: line.warehouseId,
          bucket: CONDITION_BUCKETS[line.conditionState], qtyDelta: line.quantity,
          unitCost: await getWeightedAvgCost(conn, user.companyId, line.productId),
          sourceType: 'MRTN', sourceId: returnId, sourceLineId: itemId,
          actorId: user.id, actorName: user.name,
          projectId: effectiveProjectId,
          binId: line.binId,
          idempotencyScope: `MRTN:${returnId}:${lineNo}`,
        });
        await conn.query(
          `INSERT INTO material_return_items (id, returnId, productId, warehouseId, unit, quantity, conditionState, remarks)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [itemId, returnId, line.productId, line.warehouseId, productRows[0].unitType ?? 'PCS',
           line.quantity, line.conditionState, line.remarks]
        );
      }

      if (issue) {
        const returnTotal = lines.reduce((s, l) => s + l.quantity, 0);
        const nextReturned = Number(issue.returnedQty ?? 0) + returnTotal;
        const nextStatus = nextReturned + 1e-9 >= Number(issue.quantity) ? 'Fully Returned' : 'Partially Returned';
        await conn.query(
          'UPDATE stock_issues SET returnedQty = ?, status = ?, updatedAt = ? WHERE id = ? AND companyId = ?',
          [nextReturned, nextStatus, new Date().toISOString(), issueId, user.companyId]
        );
      }

      await applyInventoryClassificationColumns(conn, 'material_returns', returnId, user.companyId, {
        ...inherited,
        projectId: effectiveProjectId,
      });

      return { id: returnId, docNo, lines: lines.length };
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
