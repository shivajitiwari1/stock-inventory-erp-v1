import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';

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
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM purchase_requisitions p ${where}`, params);
    const rows = await d1Query(
      `SELECT p.*, (SELECT COUNT(*) FROM purchase_requisition_items i WHERE i.prId = p.id) AS itemCount
       FROM purchase_requisitions p ${where} ORDER BY p.createdAt DESC LIMIT ? OFFSET ?`,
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
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'PR', fiscalYear: fiscalYearFor(), prefix: 'PR-',
      });

      await conn.query(
        `INSERT INTO purchase_requisitions
           (id, companyId, docNo, requestedBy, requestedByName, projectSite, department, requiredDate, priority, purpose, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT')`,
        [prId, user.companyId, docNo, user.id, user.name,
         asString(body.projectSite, 100), asString(body.department, 100), asDateString(body.requiredDate),
         asString(body.priority, 10) ?? 'NORMAL', asString(body.purpose, 1000)]
      );

      for (const item of items) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [item.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${item.productId}`), { status: 400 });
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
