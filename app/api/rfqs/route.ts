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
    requirePermission(user, 'rfq', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['r.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('r.status = ?'); params.push(status); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(r.docNo LIKE ? OR r.title LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [[{ total }], rows] = await Promise.all([
      d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM rfqs r ${where}`, params),
      d1Query(
      `SELECT r.*,
              (SELECT COUNT(*) FROM rfq_items i WHERE i.rfqId = r.id) AS itemCount,
              (SELECT COUNT(*) FROM supplier_quotations q WHERE q.rfqId = r.id) AS quotationCount
       FROM rfqs r ${where} ORDER BY r.createdAt DESC LIMIT ? OFFSET ?`,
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
    requirePermission(user, 'rfq', 'add');

    const body = await request.json();
    const prId = asId(body.prId);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];

    const result = await withTransaction(async (conn) => {
      interface Line { productId: string; quantity: number; remarks: string | null; prItemId: string | null }
      const lines: Line[] = [];

      if (prId) {
        const [prRows] = await conn.query<RowDataPacket[]>('SELECT id FROM purchase_requisitions WHERE id = ? AND companyId = ?', [prId, user.companyId]);
        if (!prRows[0]) throw Object.assign(new Error('Unknown purchase requisition'), { status: 400 });
        const [prItems] = await conn.query<RowDataPacket[]>('SELECT id, productId, approvedQty, requestedQty FROM purchase_requisition_items WHERE prId = ?', [prId]);
        // Quantity already requested from this PR on other non-cancelled RFQs
        // (linked lines, or same product for legacy lines created before linking).
        const [usedRows] = await conn.query<RowDataPacket[]>(
          `SELECT ri.prItemId AS prItemId, ri.productId AS productId, COALESCE(SUM(ri.quantity), 0) AS used
           FROM rfq_items ri JOIN rfqs r ON r.id = ri.rfqId
           WHERE r.companyId = ? AND r.prId = ? AND r.status NOT IN ('CANCELLED', 'REJECTED')
           GROUP BY ri.prItemId, ri.productId`,
          [user.companyId, prId]
        );
        const usedByPrItem = new Map<string, number>();
        const usedByProduct = new Map<string, number>();
        for (const u of usedRows) {
          if (u.prItemId) usedByPrItem.set(String(u.prItemId), (usedByPrItem.get(String(u.prItemId)) ?? 0) + Number(u.used));
          else usedByProduct.set(String(u.productId), (usedByProduct.get(String(u.productId)) ?? 0) + Number(u.used));
        }
        for (const it of prItems) {
          const qty = Number(it.approvedQty) > 0 ? Number(it.approvedQty) : Number(it.requestedQty);
          const left = qty - (usedByPrItem.get(String(it.id)) ?? 0) - (usedByProduct.get(String(it.productId)) ?? 0);
          if (left > 1e-9) lines.push({ productId: String(it.productId), quantity: left, remarks: null, prItemId: String(it.id) });
        }
      }

      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const productId = asId(r.productId);
        const quantity = asPositiveNumber(r.quantity);
        if (!productId || !quantity) {
          throw Object.assign(new Error('Each item needs productId and positive quantity'), { status: 400 });
        }
        lines.push({ productId, quantity, remarks: asString(r.remarks, 500), prItemId: null });
      }

      if (!lines.length) {
        throw Object.assign(
          new Error(prId ? 'Purchase requisition has no remaining quantity to request' : 'Provide items or a PR with lines'),
          { status: prId ? 409 : 400 }
        );
      }
      if (lines.length > 100) throw Object.assign(new Error('At most 100 lines'), { status: 400 });

      const rfqId = newId('rfq');
      // Inherit classification from the linked PR (explicit RFQ values win).
      const q = async (sql: string, params: unknown[]) => {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return rows as Record<string, unknown>[];
      };
      const parent = prId
        ? (await q('SELECT projectId, departmentId, workLocationId, costCentreId FROM purchase_requisitions WHERE id = ? AND companyId = ?', [prId, user.companyId]))[0]
        : null;
      const classification = await validateClassification(q, user.companyId, inheritClassification(parent, ['projectId', 'departmentId', 'workLocationId', 'costCentreId'], {
        projectId: body.projectId, departmentId: body.departmentId, workLocationId: body.workLocationId, costCentreId: body.costCentreId,
      }));
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'RFQ', fiscalYear: fiscalYearFor(), prefix: 'RFQ-',
      });
      await conn.query(
        `INSERT INTO rfqs (id, companyId, docNo, prId, title, requiredDate, dueDate, terms, status, createdBy, createdByName, projectId, departmentId, workLocationId, costCentreId)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?)`,
        [rfqId, user.companyId, docNo, prId, asString(body.title, 200), asDateString(body.requiredDate),
         asDateString(body.dueDate), asString(body.terms, 2000), user.id, user.name,
         classification.projectId ?? null, classification.departmentId ?? null, classification.workLocationId ?? null, classification.costCentreId ?? null]
      );

      for (const line of lines) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [line.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${line.productId}`), { status: 400 });
        await conn.query(
          `INSERT INTO rfq_items (id, rfqId, productId, productName, unit, quantity, remarks, prItemId)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('rfqi'), rfqId, line.productId, productRows[0].name, productRows[0].unitType ?? 'PCS', line.quantity, line.remarks, line.prItemId]
        );
      }

      return { id: rfqId, docNo };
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
