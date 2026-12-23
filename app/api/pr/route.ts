import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { validateClassification, inheritClassification } from '@/lib/classification';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'pr', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['p.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('p.status = ?'); params.push(status); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(p.docNo LIKE ? OR p.requestedByName LIKE ? OR p.projectSite LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [[{ total }], rows] = await Promise.all([
      d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM purchase_requisitions p ${where}`, params),
      d1Query(
      `SELECT p.*, (SELECT COUNT(*) FROM purchase_requisition_items i WHERE i.prId = p.id) AS itemCount
       FROM purchase_requisitions p ${where} ORDER BY p.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    ),
    ]);
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'pr', 'add');

    const body = await request.json();
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 line items' }, { status: 400 });
    }

    const items: Array<{ productId: string; requestedQty: number; estimatedRate: number | null; mreqId: string | null; mreqItemId: string | null }> = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const requestedQty = asPositiveNumber(r.requestedQty);
      if (!productId || !requestedQty) {
        return NextResponse.json({ error: 'Each item needs a valid productId and positive requestedQty' }, { status: 400 });
      }
      items.push({
        productId,
        requestedQty,
        estimatedRate: r.estimatedRate === undefined ? null : asPositiveNumber(r.estimatedRate),
        mreqId: r.mreqId === undefined ? null : asId(r.mreqId),
        mreqItemId: r.mreqItemId === undefined ? null : asId(r.mreqItemId),
      });
    }

    const result = await withTransaction(async (conn) => {
      const prId = newId('pr');
      const q = async (sql: string, params: unknown[]) => {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return rows as Record<string, unknown>[];
      };
      // Inherit classification from the linked MREQ when the PR was raised from one
      // (explicit values on the PR always win).
      const linkedMreqId = items.find((i) => i.mreqId)?.mreqId;
      const parent = linkedMreqId
        ? (await q('SELECT projectId, departmentId, workLocationId, costCentreId, sourceWarehouseId FROM mreq_requests WHERE id = ? AND companyId = ?', [linkedMreqId, user.companyId]))[0]
        : null;
      const merged = inheritClassification(parent, ['projectId', 'departmentId', 'workLocationId', 'costCentreId', 'warehouseId'], {
        projectId: body.projectId, departmentId: body.departmentId, workLocationId: body.workLocationId, costCentreId: body.costCentreId,
        warehouseId: body.sourceWarehouseId,
      });
      const classification = await validateClassification(q, user.companyId, merged);
      const nameOf = async (table: string, id: string | null | undefined) =>
        id ? String((await q(`SELECT name FROM ${table} WHERE id = ? AND companyId = ?`, [id, user.companyId]))[0]?.name ?? '') : '';
      const projectName = await nameOf('projects', classification.projectId ?? undefined);
      const departmentName = await nameOf('departments', classification.departmentId ?? undefined);

      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'PR', fiscalYear: fiscalYearFor(), prefix: 'PR-',
      });

      await conn.query(
        `INSERT INTO purchase_requisitions
           (id, companyId, docNo, requestedBy, requestedByName, projectSite, department, requiredDate, priority, purpose, status, projectId, departmentId, workLocationId, costCentreId)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?)`,
        [prId, user.companyId, docNo, user.id, user.name,
         projectName || asString(body.projectSite, 100), departmentName || asString(body.department, 100), asDateString(body.requiredDate),
         asString(body.priority, 10) ?? 'NORMAL', asString(body.purpose, 1000),
         classification.projectId ?? null, classification.departmentId ?? null, classification.workLocationId ?? null, classification.costCentreId ?? null]
      );

      for (const item of items) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [item.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${item.productId}`), { status: 400 });
        if (item.mreqId) {
          const [mreqRows] = await conn.query<RowDataPacket[]>('SELECT id, status FROM mreq_requests WHERE id = ? AND companyId = ?', [item.mreqId, user.companyId]);
          if (!mreqRows[0]) throw Object.assign(new Error('Unknown MREQ'), { status: 400 });
          if (['CANCELLED', 'REJECTED'].includes(String(mreqRows[0].status))) {
            throw Object.assign(new Error(`MREQ is ${mreqRows[0].status} and cannot be converted`), { status: 409 });
          }
        }
        if (item.mreqItemId) {
          const [mreqItemRows] = await conn.query<RowDataPacket[]>(
            `SELECT mi.id, mi.mreqId, mi.productId, mi.requestedQty, mi.approvedQty
             FROM mreq_items mi JOIN mreq_requests mr ON mr.id = mi.mreqId
             WHERE mi.id = ? AND mr.companyId = ?`,
            [item.mreqItemId, user.companyId]
          );
          const mi = mreqItemRows[0];
          if (!mi) throw Object.assign(new Error('Unknown MREQ item'), { status: 400 });
          if (item.mreqId && String(mi.mreqId) !== item.mreqId) throw Object.assign(new Error('MREQ item does not belong to MREQ'), { status: 400 });
          if (String(mi.productId) !== item.productId) throw Object.assign(new Error('MREQ item product mismatch'), { status: 400 });
          const cap = Number(mi.approvedQty ?? mi.requestedQty ?? 0);
          if (cap > 0) {
            const [usedRows] = await conn.query<RowDataPacket[]>(
              `SELECT COALESCE(SUM(pri.requestedQty),0) AS used
               FROM purchase_requisition_items pri
               JOIN purchase_requisitions pr ON pr.id = pri.prId
               WHERE pri.mreqItemId = ? AND pr.companyId = ? AND pr.status NOT IN ('CANCELLED','REJECTED')`,
              [item.mreqItemId, user.companyId]
            );
            const used = Number(usedRows[0]?.used ?? 0);
            if (used + item.requestedQty > cap + 1e-9) {
              throw Object.assign(new Error(`PR qty exceeds remaining MREQ qty (${Math.max(0, cap - used)}) for ${productRows[0].name}`), { status: 409 });
            }
          }
        }
        await conn.query(
          `INSERT INTO purchase_requisition_items (id, prId, productId, productName, unit, requestedQty, estimatedRate, mreqId, mreqItemId)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('pri'), prId, item.productId, productRows[0].name, productRows[0].unitType ?? 'PCS',
           item.requestedQty, item.estimatedRate, item.mreqId, item.mreqItemId]
        );
      }

      return { id: prId, docNo };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
