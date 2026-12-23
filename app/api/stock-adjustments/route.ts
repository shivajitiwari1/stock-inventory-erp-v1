import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { postStockEvent, newId } from '@/services/stockService';
import { validateInventoryClassification, resolveEffectiveProjectId, getWeightedAvgCost, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';

const BUCKETS = ['AVAILABLE', 'RESERVED', 'DAMAGED', 'LOST'] as const;
const TYPES = ['ADJUSTMENT', 'SCRAP'] as const;

/**
 * Stock adjustment / scrap documents. Every quantity change posts through the
 * central stock service inside ONE transaction (idempotent, non-negative).
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-management', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['a.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const type = asString(sp.get('type'), 20);
    if (type && (TYPES as readonly string[]).includes(type)) { conditions.push('a.adjustmentType = ?'); params.push(type); }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM stock_adjustments a ${where}`, params);
    const rows = await d1Query(
      `SELECT a.*, (SELECT COUNT(*) FROM stock_adjustment_items i WHERE i.adjustmentId = a.id) AS itemCount,
              (SELECT COALESCE(SUM(i.qtyDelta), 0) FROM stock_adjustment_items i WHERE i.adjustmentId = a.id) AS totalDelta
       FROM stock_adjustments a ${where} ORDER BY a.createdAt DESC LIMIT ? OFFSET ?`,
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
    requirePermission(user, 'stock-management', 'edit');

    const body = await request.json();
    const adjustmentType = asString(body.adjustmentType, 20) ?? 'ADJUSTMENT';
    if (!(TYPES as readonly string[]).includes(adjustmentType)) {
      return NextResponse.json({ error: 'adjustmentType must be ADJUSTMENT or SCRAP' }, { status: 400 });
    }
    const reason = asString(body.reason, 500);
    if (!reason) return NextResponse.json({ error: 'A reason is required' }, { status: 400 });

    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 50) {
      return NextResponse.json({ error: 'Provide 1-50 line items' }, { status: 400 });
    }

    interface Line { productId: string; warehouseId: string; bucket: typeof BUCKETS[number]; qtyDelta: number; binId: string | null }
    const lines: Line[] = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const warehouseId = asId(r.warehouseId);
      const bucket = asString(r.bucket, 20) ?? 'AVAILABLE';
      const qtyDelta = Number(r.qtyDelta);
      if (!productId || !warehouseId) {
        return NextResponse.json({ error: 'Each item needs productId and warehouseId' }, { status: 400 });
      }
      if (!(BUCKETS as readonly string[]).includes(bucket)) {
        return NextResponse.json({ error: `Unsupported bucket: ${bucket}` }, { status: 400 });
      }
      if (!Number.isFinite(qtyDelta) || qtyDelta === 0) {
        return NextResponse.json({ error: 'qtyDelta must be a non-zero number' }, { status: 400 });
      }
      lines.push({ productId, warehouseId, bucket: bucket as Line['bucket'], qtyDelta, binId: asId(r.binId) });
    }

    const classification = await validateInventoryClassification(user.companyId, {
      projectId: asId(body.projectId),
      departmentId: asId(body.departmentId),
      workLocationId: asId(body.workLocationId),
      costCentreId: asId(body.costCentreId),
    });

    const result = await withTransaction(async (conn) => {
      const adjustmentId = newId('adj');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId,
        docType: adjustmentType === 'SCRAP' ? 'SCR' : 'ADJ',
        fiscalYear: fiscalYearFor(),
        prefix: adjustmentType === 'SCRAP' ? 'SCR-' : 'ADJ-',
      });

      const effectiveProjectId = await resolveEffectiveProjectId(conn, user.companyId, lines[0].warehouseId, classification.projectId);

      await conn.query(
        `INSERT INTO stock_adjustments (id, companyId, docNo, adjustmentType, reason, notes, status, createdBy, createdByName)
         VALUES (?, ?, ?, ?, ?, ?, 'POSTED', ?, ?)`,
        [adjustmentId, user.companyId, docNo, adjustmentType, reason, asString(body.notes, 2000), user.id, user.name]
      );

      let lineNo = 0;
      for (const line of lines) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE id = ? AND companyId = ?', [line.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${line.productId}`), { status: 400 });
        const [whRows] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [line.warehouseId, user.companyId]);
        if (!whRows[0]) throw Object.assign(new Error(`Unknown warehouse: ${line.warehouseId}`), { status: 400 });
        await resolveEffectiveProjectId(conn, user.companyId, line.warehouseId, effectiveProjectId);

        lineNo += 1;
        const itemId = newId('adji');
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId: line.productId,
          warehouseId: line.warehouseId,
          bucket: line.bucket,
          qtyDelta: line.qtyDelta,
          unitCost: await getWeightedAvgCost(conn, user.companyId, line.productId),
          sourceType: adjustmentType,
          sourceId: adjustmentId,
          sourceLineId: itemId,
          actorId: user.id,
          actorName: user.name,
          projectId: effectiveProjectId,
          binId: line.binId,
          idempotencyScope: `ADJ:${adjustmentId}:${lineNo}`,
        });
        await conn.query(
          `INSERT INTO stock_adjustment_items (id, adjustmentId, productId, warehouseId, bucket, qtyDelta)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [itemId, adjustmentId, line.productId, line.warehouseId, line.bucket, line.qtyDelta]
        );
      }

      await applyInventoryClassificationColumns(conn, 'stock_adjustments', adjustmentId, user.companyId, {
        ...classification,
        projectId: effectiveProjectId,
      });

      return { id: adjustmentId, docNo, lines: lines.length };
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
