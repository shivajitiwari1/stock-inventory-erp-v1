import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { validateClassification } from '@/lib/classification';

/** List material requisitions (scoped, paginated). */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mreq', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['m.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('m.status = ?'); params.push(status); }

    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(m.docNo LIKE ? OR m.requestorName LIKE ? OR m.projectSite LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [[{ total }], rows] = await Promise.all([
      d1Query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM mreq_requests m ${where}`, params
    ),
      d1Query(
      `SELECT m.*, (SELECT COUNT(*) FROM mreq_items i WHERE i.mreqId = m.id) AS itemCount
       FROM mreq_requests m ${where}
       ORDER BY m.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    ),
    ]);
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Create a draft material requisition with line items. */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mreq', 'add');

    const body = await request.json();
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 line items' }, { status: 400 });
    }

    const items: Array<{ productId: string; requestedQty: number }> = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const requestedQty = asPositiveNumber(r.requestedQty);
      if (!productId || !requestedQty) {
        return NextResponse.json({ error: 'Each item needs a valid productId and positive requestedQty' }, { status: 400 });
      }
      items.push({ productId, requestedQty });
    }

    const result = await withTransaction(async (conn) => {
      const mreqId = newId('mreq');
      const q = async (sql: string, params: unknown[]) => {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return rows as Record<string, unknown>[];
      };
      // Shared classification: every id is validated against this company, and
      // project/department consistency is enforced server-side.
      const classification = await validateClassification(q, user.companyId, {
        projectId: body.projectId,
        departmentId: body.departmentId,
        workLocationId: body.workLocationId,
        costCentreId: body.costCentreId,
        warehouseId: body.sourceWarehouseId,
      });
      const nameOf = async (table: string, id: string | null | undefined) =>
        id ? String((await q(`SELECT name FROM ${table} WHERE id = ? AND companyId = ?`, [id, user.companyId]))[0]?.name ?? '') : '';
      const projectName = await nameOf('projects', classification.projectId ?? undefined);
      const departmentName = await nameOf('departments', classification.departmentId ?? undefined);
      const costCentreName = await nameOf('cost_centres', classification.costCentreId ?? undefined);

      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'MREQ', fiscalYear: fiscalYearFor(), prefix: 'MREQ-',
      });

      await conn.query(
        `INSERT INTO mreq_requests
           (id, companyId, docNo, requestorId, requestorName, projectSite, department, costCentre,
            sourceWarehouseId, requiredDate, priority, purpose, status, projectId, departmentId, workLocationId, costCentreId)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?)`,
        [mreqId, user.companyId, docNo, user.id, user.name,
         projectName || asString(body.projectSite, 100), departmentName || asString(body.department, 100), costCentreName || asString(body.costCentre, 100),
         classification.warehouseId ?? asId(body.sourceWarehouseId), asDateString(body.requiredDate),
         asString(body.priority, 10) ?? 'NORMAL', asString(body.purpose, 1000),
         classification.projectId ?? null, classification.departmentId ?? null, classification.workLocationId ?? null, classification.costCentreId ?? null]
      );

      for (const item of items) {
        const [productRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, name, unitType FROM products WHERE id = ?', [item.productId]
        );
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${item.productId}`), { status: 400 });
        await conn.query(
          `INSERT INTO mreq_items (id, mreqId, productId, productName, unit, requestedQty)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [newId('mreqi'), mreqId, item.productId, productRows[0].name, productRows[0].unitType ?? 'PCS', item.requestedQty]
        );
      }

      return { id: mreqId, docNo };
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
