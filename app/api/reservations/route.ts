import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asPositiveNumber, asDateString } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { postStockEvent, newId } from '@/services/stockService';
import { validateInventoryClassification, resolveEffectiveProjectId, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';

/**
 * Stock reservations: moves quantity from AVAILABLE to RESERVED (no physical
 * change). Release reverses the two ledger lines idempotently.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['r.companyId = ?'];
    const params: (string | number)[] = [user.companyId];
    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('r.status = ?'); params.push(status); }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM stock_reservations r ${where}`, params);
    const rows = await d1Query(
      `SELECT r.*, (SELECT COUNT(*) FROM stock_reservation_items i WHERE i.reservationId = r.id) AS itemCount,
              (SELECT COALESCE(SUM(i.quantity - i.releasedQty), 0) FROM stock_reservation_items i WHERE i.reservationId = r.id) AS remainingQty
       FROM stock_reservations r ${where} ORDER BY r.createdAt DESC LIMIT ? OFFSET ?`,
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
    // Store UTC wall time, as used by the rest of the tenant database.
    // Accept both existing date-only callers and the reservation date/time picker.
    let expiresAt: string | null = null;
    if (body.expiresAt != null && body.expiresAt !== '') {
      const value = body.expiresAt;
      const date = typeof value === 'string' && asDateString(value.slice(0, 10));
      if (!date || !/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?Z?)?$/.test(value)
        || date.startsWith('0000') || new Date(date).toISOString().slice(0, 10) !== date) {
        return NextResponse.json({ error: 'Enter a valid expiry date and time.' }, { status: 400 });
      }
      expiresAt = value.replace('T', ' ').replace(/Z$/, '');
    }
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 50) {
      return NextResponse.json({ error: 'Provide 1-50 line items' }, { status: 400 });
    }

    interface Line { productId: string; warehouseId: string; quantity: number; binId: string | null }
    const lines: Line[] = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const warehouseId = asId(r.warehouseId);
      const quantity = asPositiveNumber(r.quantity);
      if (!productId || !warehouseId || !quantity) {
        return NextResponse.json({ error: 'Each item needs productId, warehouseId and positive quantity' }, { status: 400 });
      }
      if (!Number.isInteger(quantity) || quantity > 2147483647) {
        return NextResponse.json({ error: 'Reserve a whole number of units per line.' }, { status: 400 });
      }
      lines.push({ productId, warehouseId, quantity, binId: asId(r.binId) });
    }

    const classification = await validateInventoryClassification(user.companyId, {
      projectId: asId(body.projectId),
      departmentId: asId(body.departmentId),
      workLocationId: asId(body.workLocationId),
      costCentreId: asId(body.costCentreId),
    });

    const result = await withTransaction(async (conn) => {
      const reservationId = newId('rsv');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'RSV', fiscalYear: fiscalYearFor(), prefix: 'RSV-',
      });

      // Project attribution: explicit project first, else the first line's warehouse.
      const [whProject] = await conn.query<RowDataPacket[]>('SELECT projectId FROM warehouses WHERE id = ? AND companyId = ?', [lines[0]?.warehouseId ?? '', user.companyId]);
      const requestedProjectId = classification.projectId ?? (whProject[0]?.projectId ? String(whProject[0].projectId) : null);
      const reservationProjectId = await resolveEffectiveProjectId(conn, user.companyId, lines[0].warehouseId, requestedProjectId);

      await conn.query(
        `INSERT INTO stock_reservations (id, companyId, docNo, referenceType, referenceId, referenceNo, projectSite, expiresAt, status, remarks, createdBy, createdByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
         [reservationId, user.companyId, docNo, asString(body.referenceType, 30), asId(body.referenceId),
          asString(body.referenceNo, 100), asString(body.projectSite, 100),
          expiresAt,
          asString(body.remarks, 500), user.id, user.name]
      );

      await applyInventoryClassificationColumns(conn, 'stock_reservations', reservationId, user.companyId, {
        ...classification,
        projectId: reservationProjectId,
      });

      let lineNo = 0;
      for (const line of lines) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE id = ? AND companyId = ?', [line.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${line.productId}`), { status: 400 });
        const [whRows] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [line.warehouseId, user.companyId]);
        if (!whRows[0]) throw Object.assign(new Error(`Unknown warehouse: ${line.warehouseId}`), { status: 400 });
        await resolveEffectiveProjectId(conn, user.companyId, line.warehouseId, reservationProjectId);

        lineNo += 1;
        const itemId = newId('rsvi');
        const common = {
          companyId: user.companyId, productId: line.productId, warehouseId: line.warehouseId,
          sourceType: 'RESERVATION', sourceId: reservationId, sourceLineId: itemId,
          actorId: user.id, actorName: user.name,
          projectId: reservationProjectId,
          binId: line.binId,
        } as const;
        await postStockEvent(conn, { ...common, bucket: 'AVAILABLE', qtyDelta: -line.quantity, idempotencyScope: `RSV:${reservationId}:${lineNo}:A` });
        await postStockEvent(conn, { ...common, bucket: 'RESERVED', qtyDelta: line.quantity, idempotencyScope: `RSV:${reservationId}:${lineNo}:R` });

        await conn.query(
          `INSERT INTO stock_reservation_items (id, reservationId, productId, warehouseId, quantity, releasedQty)
           VALUES (?, ?, ?, ?, ?, 0)`,
          [itemId, reservationId, line.productId, line.warehouseId, line.quantity]
        );
      }

      return { id: reservationId, docNo };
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
