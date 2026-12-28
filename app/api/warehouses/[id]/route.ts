import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { readWarehouseSummary } from '@/lib/warehouseReadModel';

type RouteContext = { params: Promise<{ id: string }> };
const WAREHOUSE_TYPES = ['MAIN', 'STORE', 'SITE', 'TRANSIT', 'SCRAP', 'QUARANTINE'];

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query('SELECT * FROM warehouses WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (rows.length === 0) {
      return NextResponse.json({ error: 'Warehouse not found' }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const [current] = await d1Query<Record<string, unknown>>('SELECT * FROM warehouses WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!current) {
      return NextResponse.json({ error: 'Warehouse not found' }, { status: 404 });
    }

    // Omitted fields (for example, a status-only restore) are not edits.
    const currentCode = String(current.code ?? '').trim().toUpperCase();
    const requestedCode = body.code !== undefined ? String(body.code ?? '').trim().toUpperCase() : currentCode;
    if (body.code !== undefined && !requestedCode && currentCode) {
      return NextResponse.json({ error: 'Warehouse code cannot be empty' }, { status: 400 });
    }
    const requestedType = body.warehouseType !== undefined ? String(body.warehouseType) : String(current.warehouseType ?? 'MAIN');
    if (body.warehouseType !== undefined && !WAREHOUSE_TYPES.includes(requestedType)) {
      return NextResponse.json({ error: 'Unknown warehouse type' }, { status: 400 });
    }
    const codeChanged = requestedCode !== currentCode;
    const typeChanged = requestedType !== String(current.warehouseType ?? 'MAIN');
    const identityChanged = codeChanged || typeChanged;
    const code = codeChanged ? requestedCode : current.code;
    const warehouseType = typeChanged ? requestedType : current.warehouseType;
    if (codeChanged) {
      // tenantHandler holds the company registry write lock for the entire
      // request; POST and PUT cannot race one another on this duplicate check.
      const duplicate = await d1Query('SELECT id FROM warehouses WHERE companyId = ? AND code = ? AND id <> ?', [user.companyId, code, id]);
      if (duplicate.length) return NextResponse.json({ error: 'Warehouse code already exists' }, { status: 409 });
    }

    const now = new Date().toISOString();
    const name    = body.name    ?? current.name;
    const location = body.location ?? current.location;
    const address = body.address ?? current.address;
    const manager = body.manager ?? current.manager;
    const capacity = body.capacity !== undefined ? Number(body.capacity) : Number(current.capacity ?? 0);
    if (!Number.isFinite(capacity) || capacity < 0) return NextResponse.json({ error: 'Capacity must be a non-negative number' }, { status: 400 });
    const status  = body.status  ?? current.status;
    const capMode = body.capacityMode !== undefined ? String(body.capacityMode) : String(current.capacityMode ?? 'QUANTITY');
    if (!['QUANTITY', 'WEIGHT', 'VOLUME', 'PALLETS', 'LOCATIONS'].includes(capMode)) return NextResponse.json({ error: 'Unknown capacity mode' }, { status: 400 });
    const enforcement = body.enforcement !== undefined ? String(body.enforcement) : String(current.enforcement ?? 'WARN');
    if (!['WARN', 'STRICT'].includes(enforcement)) return NextResponse.json({ error: 'Unknown enforcement mode' }, { status: 400 });
    const warningThreshold = body.warningThreshold !== undefined ? Number(body.warningThreshold) : Number(current.warningThreshold ?? 80);
    if (!Number.isInteger(warningThreshold) || warningThreshold < 1 || warningThreshold > 100) {
      return NextResponse.json({ error: 'Warning threshold must be between 1 and 100' }, { status: 400 });
    }
    const binTracking = body.binTracking !== undefined ? (Number(body.binTracking) === 1 ? 1 : 0) : Number(current.binTracking ?? 0);

    // Project ownership / shared flag (validated against the caller's company).
    const sharedRaw = body.shared !== undefined ? body.shared : current.shared;
    const shared = sharedRaw === true || Number(sharedRaw) === 1 ? 1 : 0;
    const projectId: string | null = shared ? null : String(body.projectId !== undefined ? (body.projectId ?? '') : (current.projectId ?? '')) || null;
    if (projectId) {
      const proj = await d1Query('SELECT id FROM projects WHERE id = ? AND companyId = ?', [projectId, user.companyId]);
      if (!proj.length) return NextResponse.json({ error: 'Unknown project for this company' }, { status: 400 });
    }
    const ownershipChanged = Number(current.shared ?? 0) !== shared || String(current.projectId ?? '') !== String(projectId ?? '');
    // Preserve the identity of warehouses with stock/history; the old route
    // never changed either identity field. Permit edits to unused warehouses.
    if (ownershipChanged || identityChanged) {
      const alloc = await d1Query<{ n: number }>(
        'SELECT COUNT(*) AS n FROM stock_allocations WHERE companyId = ? AND warehouseId = ?',
        [user.companyId, id]
      );
      if (Number(alloc[0]?.n ?? 0) > 0) {
        return NextResponse.json({ error: identityChanged ? 'This warehouse has project stock allocations. Release them before changing its code or type.' : 'This warehouse has project stock allocations. Release them before changing its project or shared setting.' }, { status: 409 });
      }
      const held = await d1Query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM inventory WHERE warehouseId = ? AND companyId = ?
           AND (COALESCE(availableQuantity, 0) + COALESCE(reservedQuantity, 0) + COALESCE(damagedQuantity, 0) + COALESCE(lostQuantity, 0)) <> 0`,
        [id, user.companyId]
      );
      const ledger = await d1Query<{ n: number }>('SELECT COUNT(*) AS n FROM stock_ledger WHERE warehouseId = ? AND companyId = ?', [id, user.companyId]);
      if (Number(held[0]?.n ?? 0) > 0 || Number(ledger[0]?.n ?? 0) > 0) {
        return NextResponse.json({ error: identityChanged ? 'This warehouse has stock or transaction history. Use an authorized migration workflow to change its code or type.' : 'This warehouse has stock or transaction history. Use an authorized migration workflow to change its project.' }, { status: 409 });
      }
    }

    // When reactivating a warehouse, clear the archivedAt timestamp
    const archivedAt = body.status === 'ACTIVE' ? null : (body.archivedAt ?? current.archivedAt ?? null);

    await d1Run(
      `UPDATE warehouses
       SET name = ?, code = ?, warehouseType = ?, location = ?, address = ?, manager = ?, capacity = ?, capacityUnit = ?, capacityMode = ?, warningThreshold = ?, enforcement = ?, status = ?, archivedAt = ?, projectId = ?, shared = ?, binTracking = ?, updatedAt = ?
       WHERE id = ? AND companyId = ?`,
      [name, code, warehouseType, location, address, manager, capacity, body.capacityUnit ?? current.capacityUnit ?? 'UNITS', capMode, warningThreshold, enforcement,
       status, archivedAt, projectId, shared, binTracking, now, id, user.companyId]
    );

    // Enabling bin tracking: ensure the explicitly identified default bin exists
    // and allocate currently unassigned stock to it (never invent bin positions).
    if (binTracking && !Number(current.binTracking ?? 0)) {
      const [existingBin] = await d1Query<{ id: string }>('SELECT id FROM bins WHERE warehouseId = ? AND companyId = ? ORDER BY code LIMIT 1', [id, user.companyId]);
      let defaultBinId = existingBin?.id;
      if (!defaultBinId) {
        defaultBinId = `bin_unalloc_${id}`;
        await d1Run(
          `INSERT INTO bins (id, companyId, code, name, status, warehouseId, binType) VALUES (?, ?, ?, 'Unallocated', 'ACTIVE', ?, 'GENERAL')`,
          [defaultBinId, user.companyId, `UNALLOC-${id.slice(-6).toUpperCase()}`, id]
        );
      }
      const invRows = await d1Query<{ productId: string; a: number; r: number; d: number; l: number; t: number }>(
        `SELECT productId, SUM(availableQuantity) AS a, SUM(reservedQuantity) AS r, SUM(damagedQuantity) AS d, SUM(lostQuantity) AS l, SUM(totalQuantity) AS t
           FROM inventory WHERE warehouseId = ? AND companyId = ? GROUP BY productId`,
        [id, user.companyId]
      );
      for (const inv of invRows) {
        const [agg] = await d1Query<{ a: number; r: number; d: number; l: number; t: number }>(
          `SELECT COALESCE(SUM(bs.availableQuantity), 0) AS a, COALESCE(SUM(bs.reservedQuantity), 0) AS r,
                  COALESCE(SUM(bs.damagedQuantity), 0) AS d, COALESCE(SUM(bs.lostQuantity), 0) AS l, COALESCE(SUM(bs.totalQuantity), 0) AS t
             FROM bin_stock bs JOIN bins b ON b.id = bs.binId
            WHERE b.warehouseId = ? AND bs.productId = ?`,
          [id, inv.productId]
        );
        const da = Math.max(Number(inv.a) - Number(agg?.a ?? 0), 0);
        const dr = Math.max(Number(inv.r) - Number(agg?.r ?? 0), 0);
        const dd = Math.max(Number(inv.d) - Number(agg?.d ?? 0), 0);
        const dl = Math.max(Number(inv.l) - Number(agg?.l ?? 0), 0);
        const dt = Math.max(Number(inv.t) - Number(agg?.t ?? 0), 0);
        if (!(da || dr || dd || dl || dt)) continue;
        await d1Run(
          `INSERT INTO bin_stock (id, companyId, binId, productId, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, totalQuantity, lastUpdated)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (binId, productId) DO NOTHING`,
          [`bs_sync_${inv.productId}_${defaultBinId}`.slice(0, 60), user.companyId, defaultBinId, inv.productId, 0, 0, 0, 0, 0, now]
        );
        await d1Run(
          `UPDATE bin_stock SET availableQuantity = availableQuantity + ?, reservedQuantity = reservedQuantity + ?, damagedQuantity = damagedQuantity + ?, lostQuantity = lostQuantity + ?, totalQuantity = totalQuantity + ?, lastUpdated = ?
            WHERE binId = ? AND productId = ?`,
          [da, dr, dd, dl, dt, now, defaultBinId, inv.productId]
        );
      }
    }

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'UPDATE', entityType: 'warehouse', entityId: id, details: String(name), userId, userName, ipAddress: getClientIp(request) });

    const updated = await readWarehouseSummary(user.companyId, id);
    if (!updated) return NextResponse.json({ error: 'Warehouse not found after update' }, { status: 500 });
    return NextResponse.json(updated);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to update warehouse' }, { status: 500 });
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const existing = await d1Query('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (existing.length === 0) {
      return NextResponse.json({ error: 'Warehouse not found' }, { status: 404 });
    }

    const now = new Date().toISOString();

    // Soft-delete: archive the warehouse rather than hard-deleting it
    await d1Run(
      `UPDATE warehouses SET status = ?, archivedAt = ?, updatedAt = ? WHERE id = ? AND companyId = ?`,
      ['ARCHIVED', now, now, id, user.companyId]
    );

    const archived = await readWarehouseSummary(user.companyId, id);
    if (!archived) return NextResponse.json({ error: 'Warehouse not found after archive' }, { status: 500 });
    return NextResponse.json(archived);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to archive warehouse' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
