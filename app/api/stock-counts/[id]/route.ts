import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString, asNonNegativeNumber } from '@/lib/validation';
import { submitForApproval, decideApproval, getApprovalSteps } from '@/services/approvalService';
import { postStockEvent } from '@/services/stockService';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-management', 'view');
    const { id } = await context.params;

    const [header] = await d1Query('SELECT * FROM stock_counts WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const items = await d1Query(
      `SELECT i.*, p.name AS productName, p.unitType AS unit
       FROM stock_count_items i LEFT JOIN products p ON p.id = i.productId
       WHERE i.countId = ? ORDER BY p.name`,
      [id]
    );
    const approvals = await d1Query(
      `SELECT a.id, a.status, a.currentStep, s.stepNo, s.requiredRole, s.decision, s.approverName, s.comment
       FROM approval_requests a LEFT JOIN approval_steps s ON s.requestId = a.id
       WHERE a.docType = 'COUNT' AND a.docId = ? ORDER BY s.stepNo`,
      [id]
    );
    return NextResponse.json({ ...(header as object), items, approvals });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * PATCH: record counted quantities while the count is in COUNTING state.
 * Body: { items: [{ id, countedQty }] }
 */
async function runPATCH(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-management', 'edit');
    const { id } = await context.params;
    const body = await request.json();
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 500) {
      return NextResponse.json({ error: 'Provide 1-500 counted lines' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_counts WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });
      if (doc.status !== 'COUNTING') throw Object.assign(new Error('Count is not open for counting'), { status: 409 });

      let updated = 0;
      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const itemId = asString(r.id, 64);
        const countedQty = asNonNegativeNumber(r.countedQty);
        if (!itemId || countedQty === null) continue;
        const [itemRows] = await conn.query<RowDataPacket[]>('SELECT id, systemQty FROM stock_count_items WHERE id = ? AND countId = ?', [itemId, id]);
        if (!itemRows[0]) continue;
        const variance = countedQty - Number(itemRows[0].systemQty);
        await conn.query('UPDATE stock_count_items SET countedQty = ?, variance = ? WHERE id = ?', [countedQty, variance, itemId]);
        updated += 1;
      }
      return { updated };
    });

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

/** Actions: { action: 'submit' | 'approve' | 'reject' | 'post' | 'cancel' }. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);
    const comment = asString(body.comment, 1000);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_counts WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'submit') {
        requirePermission(user, 'stock-management', 'edit');
        if (doc.status !== 'COUNTING') throw Object.assign(new Error('Only an open count can be submitted'), { status: 409 });
        const [uncounted] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM stock_count_items WHERE countId = ? AND countedQty IS NULL', [id]);
        if (Number(uncounted[0].cnt) > 0) {
          throw Object.assign(new Error(`${uncounted[0].cnt} lines are not counted yet`), { status: 409 });
        }
        await submitForApproval(conn, {
          companyId: user.companyId, docType: 'COUNT', docId: id,
          requestedBy: user.id, requestedByName: user.name,
          snapshot: { docNo: doc.docNo, warehouseId: doc.warehouseId },
          steps: await getApprovalSteps(conn, user.companyId, 'COUNT'),
        });
        await conn.query(`UPDATE stock_counts SET status = 'SUBMITTED' WHERE id = ?`, [id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve' || action === 'reject') {
        requirePermission(user, 'stock-management', 'approve');
        if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Count is not awaiting approval'), { status: 409 });
        const [approvals] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM approval_requests WHERE docType = 'COUNT' AND docId = ? AND status = 'PENDING' FOR UPDATE`, [id]
        );
        if (!approvals[0]) throw Object.assign(new Error('No pending approval found'), { status: 409 });
        const decision = await decideApproval(conn, {
          requestId: approvals[0].id, approverId: user.id, approverName: user.name,
          approverRole: user.role, decision: action === 'approve' ? 'APPROVED' : 'REJECTED', comment: comment ?? undefined,
        });
        if (decision.status === 'APPROVED') {
          await conn.query(`UPDATE stock_counts SET status = 'APPROVED', approvedBy = ?, approvedAt = NOW() WHERE id = ?`, [user.id, id]);
        } else if (decision.status === 'REJECTED') {
          await conn.query(`UPDATE stock_counts SET status = 'REJECTED' WHERE id = ?`, [id]);
        }
        return { status: decision.status };
      }

      if (action === 'post') {
        requirePermission(user, 'stock-management', 'approve');
        if (doc.status !== 'APPROVED') throw Object.assign(new Error('Count must be approved before posting'), { status: 409 });
        const [items] = await conn.query<RowDataPacket[]>(
          `SELECT id, productId, warehouseId, bucket, variance FROM stock_count_items
           WHERE countId = ? AND countedQty IS NOT NULL AND variance <> 0 FOR UPDATE`, [id]
        );
        let posted = 0;
        for (const item of items) {
          await postStockEvent(conn, {
            companyId: user.companyId, productId: item.productId, warehouseId: item.warehouseId,
            bucket: (item.bucket ?? 'AVAILABLE') as 'AVAILABLE',
            qtyDelta: Number(item.variance),
            sourceType: 'COUNT', sourceId: id, sourceLineId: item.id,
            actorId: user.id, actorName: user.name,
            idempotencyScope: `COUNT:${id}:${item.id}`,
          });
          posted += 1;
        }
        await conn.query(`UPDATE stock_counts SET status = 'POSTED' WHERE id = ?`, [id]);
        return { status: 'POSTED', posted };
      }

      if (action === 'cancel') {
        requirePermission(user, 'stock-management', 'edit');
        if (!['COUNTING', 'SUBMITTED', 'REJECTED'].includes(doc.status)) {
          throw Object.assign(new Error('Cannot cancel this count'), { status: 409 });
        }
        await conn.query(
          `UPDATE approval_requests SET status = 'CANCELLED', decidedAt = NOW() WHERE docType = 'COUNT' AND docId = ? AND status = 'PENDING'`, [id]
        );
        await conn.query(`UPDATE stock_counts SET status = 'CANCELLED' WHERE id = ?`, [id]);
        return { status: 'CANCELLED' };
      }

      throw Object.assign(new Error('Unknown action'), { status: 400 });
    });

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const PATCH=tenantHandler(runPATCH)
export const POST=tenantHandler(runPOST)
