import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket, type PoolConnection } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';


async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const projectId = String(request.nextUrl.searchParams.get('projectId') ?? '');
    const transfers = projectId
      ? await d1Query('SELECT * FROM stock_transfers WHERE companyId = ? AND (fromProjectId = ? OR toProjectId = ?) ORDER BY date DESC', [user.companyId, projectId, projectId])
      : await d1Query('SELECT * FROM stock_transfers WHERE companyId = ? ORDER BY date DESC', [user.companyId]);
    return NextResponse.json(transfers);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** Resolve productId by name if not already known (company-scoped). */
async function resolveProductId(conn: PoolConnection, companyId: string, productId: string, productName: string): Promise<string> {
  if (productId) {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE id = ? AND companyId = ? LIMIT 1', [productId, companyId]);
    return rows[0]?.id ? String(rows[0].id) : '';
  }
  if (!productName) return '';
  const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE name = ? AND companyId = ? LIMIT 1', [productName, companyId]);
  return rows[0]?.id ? String(rows[0].id) : '';
}

/**
 * Create a stock transfer. Project allocation is derived server-side from the
 * selected warehouses - the client cannot claim a project that the warehouse
 * does not belong to. New transfers always start in DRAFT; stock moves only
 * through the authorized workflow, never by passing a status.
 */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const date = new Date().toISOString();
    const qty = Number(body.quantity ?? 0);
    const transferType = ['INTERNAL', 'CENTRAL_TO_PROJECT', 'PROJECT_TO_CENTRAL', 'PROJECT_TO_PROJECT'].includes(String(body.transferType))
      ? String(body.transferType) : 'INTERNAL';

    if (!Number.isInteger(qty) || qty <= 0 || qty > 2147483647) {
      return NextResponse.json({ error: 'Transfer quantity must be a positive whole number.' }, { status: 400 });
    }
    if (!body.fromWarehouseId || !body.toWarehouseId) {
      return NextResponse.json({ error: 'fromWarehouseId and toWarehouseId are required' }, { status: 400 });
    }
    if (body.fromWarehouseId === body.toWarehouseId) {
      return NextResponse.json({ error: 'Source and destination warehouse must differ' }, { status: 400 });
    }

    const created = await withTransaction(async (conn) => {
      const [warehouses] = await conn.query<RowDataPacket[]>(
        'SELECT id, projectId FROM warehouses WHERE id IN (?, ?) AND companyId = ?',
        [body.fromWarehouseId, body.toWarehouseId, user.companyId]
      );
      if (warehouses.length !== 2) {
        throw Object.assign(new Error('Unknown source or destination warehouse'), { status: 400 });
      }
      const projectOf = (whId: string) => warehouses.find((w) => w.id === whId)?.projectId ?? null;
      const fromProjectId = projectOf(body.fromWarehouseId);
      const toProjectId = projectOf(body.toWarehouseId);

      let resolvedProductId: string;
      try {
        resolvedProductId = await resolveProductId(conn, user.companyId, body.productId ?? '', body.productName ?? '');
      } catch (e) {
        throw Object.assign(new Error((e as Error).message), { status: 400 });
      }
      if (!resolvedProductId) {
        throw Object.assign(new Error('A valid product is required for a stock transfer'), { status: 400 });
      }
      const binId = typeof body.binId === 'string' && body.binId.trim() ? body.binId.trim() : null;
      const toBinId = typeof body.toBinId === 'string' && body.toBinId.trim() ? body.toBinId.trim() : null;

      await conn.query(
        `INSERT INTO stock_transfers
           (id, companyId, fromWarehouseId, toWarehouseId, fromProjectId, toProjectId, transferType,
            productName, productId, unit, quantity, receivedQty, status, date, expectedReceiptDate,
            reason, remarks, requestedBy, binId, toBinId)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'DRAFT', ?, ?, ?, ?, ?, ?, ?)`,
        [id, user.companyId, body.fromWarehouseId, body.toWarehouseId, fromProjectId, toProjectId, transferType,
         body.productName ?? null, resolvedProductId, body.unit ?? null, qty, date, body.expectedReceiptDate ?? null,
         body.reason ?? null, body.remarks ?? null, user.id, binId, toBinId]
      );

      const [row] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_transfers WHERE id = ?', [id]);
      return row[0];
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create transfer' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
