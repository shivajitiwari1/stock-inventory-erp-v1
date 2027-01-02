import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { getApprovalSteps, submitForApproval } from '@/services/approvalService';
import { validateInventoryClassification, resolveEffectiveProjectId, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';

const BUCKETS = ['AVAILABLE', 'RESERVED', 'DAMAGED', 'LOST'] as const;
const TYPES = ['ADJUSTMENT', 'SCRAP'] as const;

/**
 * Stock adjustment / scrap documents. Creating one only submits it: stock moves
 * when a second user approves it (see services/adjustmentService.ts).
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
    const rows = await d1Query<Record<string, unknown>>(
      `SELECT a.*, (SELECT COUNT(*) FROM stock_adjustment_items i WHERE i.adjustmentId = a.id) AS itemCount,
              (SELECT COALESCE(SUM(i.qtyDelta), 0) FROM stock_adjustment_items i WHERE i.adjustmentId = a.id) AS totalDelta,
              (SELECT q.id FROM approval_requests q WHERE q.docType = 'ADJ' AND q.docId = a.id AND q.status = 'PENDING' LIMIT 1) AS approvalId,
              (SELECT s.approverName FROM approval_requests q JOIN approval_steps s ON s.requestId = q.id
                WHERE q.docType = 'ADJ' AND q.docId = a.id AND s.decision IS NOT NULL ORDER BY s.stepNo DESC LIMIT 1) AS approverName
       FROM stock_adjustments a ${where} ORDER BY a.createdAt DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    // The approver needs to see what will move before deciding.
    const pending = rows.filter((row) => row.approvalId).map((row) => String(row.id));
    const items = pending.length ? await d1Query<Record<string, unknown>>(
      `SELECT i.adjustmentId, p.name AS productName, w.name AS warehouseName, i.bucket, i.qtyDelta
       FROM stock_adjustment_items i LEFT JOIN products p ON p.id = i.productId LEFT JOIN warehouses w ON w.id = i.warehouseId
       WHERE i.adjustmentId IN (${pending.map(() => '?').join(', ')}) ORDER BY i.id`, pending) : [];
    return NextResponse.json({ rows: rows.map((row) => ({ ...row, items: items.filter((item) => item.adjustmentId === row.id) })), total, page, pageSize });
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
         VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, ?)`,
        [adjustmentId, user.companyId, docNo, adjustmentType, reason, asString(body.notes, 2000), user.id, user.name]
      );

      // Early warning only; the approval re-checks every balance under lock.
      const change = new Map<string, number>();
      const bins: Record<string, string> = {};
      for (const line of lines) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE id = ? AND companyId = ?', [line.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${line.productId}`), { status: 400 });
        const [whRows] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [line.warehouseId, user.companyId]);
        if (!whRows[0]) throw Object.assign(new Error(`Unknown warehouse: ${line.warehouseId}`), { status: 400 });

        const key = `${line.productId}|${line.warehouseId}|${line.bucket}`;
        change.set(key, (change.get(key) ?? 0) + line.qtyDelta);
        const itemId = newId('adji');
        if (line.binId) bins[itemId] = line.binId;
        await conn.query(
          `INSERT INTO stock_adjustment_items (id, adjustmentId, productId, warehouseId, bucket, qtyDelta)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [itemId, adjustmentId, line.productId, line.warehouseId, line.bucket, line.qtyDelta]
        );
      }

      for (const [key, delta] of change) {
        if (delta >= 0) continue;
        const [productId, warehouseId, bucket] = key.split('|');
        const column = { AVAILABLE: 'availableQuantity', RESERVED: 'reservedQuantity', DAMAGED: 'damagedQuantity', LOST: 'lostQuantity' }[bucket as Line['bucket']];
        const [stock] = await conn.query<RowDataPacket[]>(`SELECT ${column} AS qty FROM inventory WHERE productId = ? AND warehouseId = ? AND companyId = ?`, [productId, warehouseId, user.companyId]);
        const have = Number(stock[0]?.qty ?? 0);
        if (have + delta < -1e-9) throw Object.assign(new Error(`Insufficient ${bucket.toLowerCase()} stock (have ${have}, need ${Math.abs(delta)})`), { status: 409 });
      }

      await applyInventoryClassificationColumns(conn, 'stock_adjustments', adjustmentId, user.companyId, {
        ...classification,
        projectId: effectiveProjectId,
      });

      const { requestId } = await submitForApproval(conn, {
        companyId: user.companyId, docType: 'ADJ', docId: adjustmentId,
        requestedBy: user.id, requestedByName: user.name,
        snapshot: { docNo, adjustmentType, reason, bins },
        steps: await getApprovalSteps(conn, user.companyId, 'ADJ'),
      });

      return { id: adjustmentId, docNo, lines: lines.length, status: 'SUBMITTED', approvalId: requestId };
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
