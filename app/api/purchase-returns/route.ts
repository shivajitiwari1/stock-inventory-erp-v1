import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asPositiveNumber, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { postStockEvent, newId } from '@/services/stockService';
import { creditPurchaseReturn, parseCredit } from '@/lib/supplierCredit';
import { getClientIp } from '@/lib/auditLog';
import { validateInventoryClassification, resolveEffectiveProjectId, getWeightedAvgCost, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';

/**
 * Purchase Return: material physically goes back to the supplier.
 * Stock is deducted from AVAILABLE through the central engine, and the
 * linked GRN item's returnedQty is capped at what was accepted. Units already
 * billed on an approved invoice also reduce that supplier payable.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const where = 'WHERE r.companyId = ?';
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM purchase_returns r ${where}`, [user.companyId]);
    const rows = await d1Query<Record<string, unknown>>(
      `SELECT r.*, (SELECT COUNT(*) FROM purchase_return_items i WHERE i.returnId = r.id) AS itemCount,
              (SELECT a.changes FROM audit_logs a WHERE a.entityType = 'purchase_return' AND a.entityId = r.id AND a.action = 'SUPPLIER_CREDIT' LIMIT 1) AS creditJson
       FROM purchase_returns r ${where} ORDER BY r.createdAt DESC LIMIT ? OFFSET ?`,
      [user.companyId, pageSize, offset]
    );
    return NextResponse.json({ rows: rows.map(({ creditJson, ...row }) => ({ ...row, credit: parseCredit(creditJson) })), total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'approve');

    const body = await request.json();
    const grnId = asId(body.grnId);
    const reason = asString(body.reason, 500);
    if (!reason) return NextResponse.json({ error: 'A reason is required' }, { status: 400 });

    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 line items' }, { status: 400 });
    }

    interface Line { grnItemId: string | null; productId: string; warehouseId: string; quantity: number; rate: number | null; binId: string | null }
    const lines: Line[] = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const warehouseId = asId(r.warehouseId);
      const quantity = asPositiveNumber(r.quantity);
      if (!productId || !warehouseId || !quantity) {
        return NextResponse.json({ error: 'Each item needs productId, warehouseId and positive quantity' }, { status: 400 });
      }
      lines.push({ grnItemId: asId(r.grnItemId), productId, warehouseId, quantity, rate: asNonNegativeNumber(r.rate), binId: asId(r.binId) });
    }

    if (lines.some((line) => Boolean(line.grnItemId) !== Boolean(grnId))) {
      return NextResponse.json({ error: 'A return against a GRN needs the GRN line for every item' }, { status: 400 });
    }

    const classification = await validateInventoryClassification(user.companyId, {
      projectId: asId(body.projectId),
      departmentId: asId(body.departmentId),
      workLocationId: asId(body.workLocationId),
      costCentreId: asId(body.costCentreId),
    });

    const result = await withTransaction(async (conn) => {
      let supplierId: string | null = asId(body.supplierId);
      let supplierName: string | null = asString(body.supplierName, 255);
      let poId: string | null = asId(body.poId);
      let inherited = classification;

      if (grnId) {
        const [grnRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, poId, supplierId, supplierName, companyId, projectId, departmentId, workLocationId, costCentreId FROM grn_receipts WHERE id = ? AND companyId = ? FOR UPDATE',
          [grnId, user.companyId]
        );
        const grn = grnRows[0];
        if (!grn) throw Object.assign(new Error('Unknown GRN'), { status: 400 });
        poId = grn.poId;
        supplierId = grn.supplierId;
        supplierName = grn.supplierName;
        // Inherit the GRN classification for every field not explicitly provided.
        for (const field of ['projectId', 'departmentId', 'workLocationId', 'costCentreId'] as const) {
          const value = grn[field];
          if (!inherited[field] && value) inherited = { ...inherited, [field]: String(value) };
        }
      }

      const effectiveProjectId = await resolveEffectiveProjectId(conn, user.companyId, lines[0].warehouseId, inherited.projectId);

      const returnId = newId('prtn');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'PRTN', fiscalYear: fiscalYearFor(), prefix: 'PRTN-',
      });

      await conn.query(
        `INSERT INTO purchase_returns (id, companyId, docNo, poId, grnId, supplierId, supplierName, reason, status, createdBy, createdByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?)`,
        [returnId, user.companyId, docNo, poId, grnId, supplierId, supplierName, reason, user.id, user.name]
      );

      let lineNo = 0;
      const returned = new Map<string, number>();
      for (const line of lines) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, unitType FROM products WHERE id = ? AND companyId = ?', [line.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${line.productId}`), { status: 400 });
        const [whRows] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [line.warehouseId, user.companyId]);
        if (!whRows[0]) throw Object.assign(new Error(`Unknown warehouse: ${line.warehouseId}`), { status: 400 });

        if (line.grnItemId) {
          const [itemRows] = await conn.query<RowDataPacket[]>(
            'SELECT id, grnId, productId, acceptedQty, returnedQty FROM grn_items WHERE id = ? FOR UPDATE', [line.grnItemId]
          );
          const item = itemRows[0];
          if (!item || (grnId && item.grnId !== grnId)) throw Object.assign(new Error('GRN line mismatch'), { status: 400 });
          if (item.productId !== line.productId) throw Object.assign(new Error('Product does not match GRN line'), { status: 400 });
          const eligible = Number(item.acceptedQty) - Number(item.returnedQty ?? 0);
          if (line.quantity > eligible + 1e-9) {
            throw Object.assign(new Error(`Return exceeds eligible quantity (${eligible})`), { status: 409 });
          }
          await conn.query('UPDATE grn_items SET returnedQty = returnedQty + ? WHERE id = ?', [line.quantity, line.grnItemId]);
        }

        returned.set(line.productId, (returned.get(line.productId) ?? 0) + line.quantity);
        lineNo += 1;
        const itemId = newId('prtni');
        await postStockEvent(conn, {
          companyId: user.companyId, productId: line.productId, warehouseId: line.warehouseId,
          bucket: 'AVAILABLE', qtyDelta: -line.quantity,
          unitCost: line.rate ?? await getWeightedAvgCost(conn, user.companyId, line.productId),
          sourceType: 'PURCHASE_RETURN', sourceId: returnId, sourceLineId: itemId,
          actorId: user.id, actorName: user.name,
          projectId: effectiveProjectId,
          binId: line.binId,
          idempotencyScope: `PRTN:${returnId}:${lineNo}`,
        });
        await conn.query(
          `INSERT INTO purchase_return_items (id, returnId, grnItemId, productId, warehouseId, unit, quantity, rate)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [itemId, returnId, line.grnItemId, line.productId, line.warehouseId,
           productRows[0].unitType ?? 'PCS', line.quantity, line.rate]
        );
      }

      await applyInventoryClassificationColumns(conn, 'purchase_returns', returnId, user.companyId, {
        ...inherited,
        projectId: effectiveProjectId,
      });

      const credit = grnId ? await creditPurchaseReturn(conn, {
        companyId: user.companyId, grnId, returnId, docNo, returned, actor: user, auditId: newId('aud'), ipAddress: getClientIp(request),
      }) : null;

      return { id: returnId, docNo, lines: lines.length, credit };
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
