import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { withCapacity } from '@/lib/warehouseCapacity';
import { readWarehouseSummary } from '@/lib/warehouseReadModel';

const CAPACITY_MODES = ['QUANTITY', 'WEIGHT', 'VOLUME', 'PALLETS', 'LOCATIONS'];
const ENFORCEMENT = ['WARN', 'STRICT'];
const WAREHOUSE_TYPES = ['MAIN', 'STORE', 'SITE', 'TRANSIT', 'SCRAP', 'QUARANTINE'];

async function physicalUsage(companyId: string, warehouseIds: string[]): Promise<Record<string, number>> {
  if (!warehouseIds.length) return {};
  const rows = await d1Query<{ warehouseId: string; usage: number }>(
    `SELECT warehouseId,
            COALESCE(SUM(COALESCE(availableQuantity, 0) + COALESCE(reservedQuantity, 0) + COALESCE(damagedQuantity, 0)), 0) AS usage
       FROM inventory WHERE companyId = ? GROUP BY warehouseId`,
    [companyId]
  );
  return Object.fromEntries(rows.map((r) => [String(r.warehouseId), Number(r.usage)]));
}

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const params = request.nextUrl.searchParams;
    const where: string[] = ['w.companyId = ?'];
    const args: unknown[] = [user.companyId];
    if (params.get('projectId')) { where.push('w.projectId = ?'); args.push(params.get('projectId')); }
    if (params.get('status')) { where.push('w.status = ?'); args.push(params.get('status')); }
    if (params.get('type')) { where.push('w.warehouseType = ?'); args.push(params.get('type')); }
    if (params.get('q')) { where.push('(w.name LIKE ? OR w.code LIKE ? OR w.location LIKE ?)'); const p = `%${params.get('q')}%`; args.push(p, p, p); }
    if (params.get('includeArchived') !== '1') where.push("COALESCE(w.status, 'ACTIVE') <> 'ARCHIVED'");

    const rows = await d1Query<Record<string, unknown>>(
      `SELECT w.*, p.name AS projectName, p.code AS projectCode
         FROM warehouses w
         LEFT JOIN projects p ON p.id = w.projectId AND p.companyId = w.companyId
        WHERE ${where.join(' AND ')}
        ORDER BY w.createdAt DESC`,
      args
    );
    const usage = await physicalUsage(user.companyId, rows.map((r) => String(r.id)));
    return NextResponse.json(rows.map((r) => withCapacity(r, usage[String(r.id)] ?? 0)));
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const name = String(body.name ?? '').trim();
    if (!name) return NextResponse.json({ error: 'Warehouse name is required' }, { status: 400 });

    const shared = body.shared === true || Number(body.shared) === 1;
    const projectId = shared ? null : String(body.projectId ?? '').trim() || null;
    if (!shared && !projectId) {
      return NextResponse.json({ error: 'Project is required for a warehouse' }, { status: 400 });
    }
    if (projectId) {
      const proj = await d1Query('SELECT id FROM projects WHERE id = ? AND companyId = ?', [projectId, user.companyId]);
      if (!proj.length) return NextResponse.json({ error: 'Unknown project for this company' }, { status: 400 });
    }

    const capacity = Number(body.capacity ?? 0);
    if (!Number.isFinite(capacity) || capacity < 0) return NextResponse.json({ error: 'Capacity must be a non-negative number' }, { status: 400 });
    const warningThreshold = Number(body.warningThreshold ?? 80);
    if (!Number.isInteger(warningThreshold) || warningThreshold < 1 || warningThreshold > 100) {
      return NextResponse.json({ error: 'Warning threshold must be between 1 and 100' }, { status: 400 });
    }
    const capacityMode = CAPACITY_MODES.includes(String(body.capacityMode)) ? String(body.capacityMode) : 'QUANTITY';
    const enforcement = ENFORCEMENT.includes(String(body.enforcement)) ? String(body.enforcement) : 'WARN';
    const warehouseType = WAREHOUSE_TYPES.includes(String(body.warehouseType)) ? String(body.warehouseType) : 'MAIN';
    const binTracking = Number(body.binTracking) === 1 ? 1 : 0;

    const id = Date.now().toString() + Math.random().toString(36).slice(2);
    const code = String(body.code ?? '').trim().toUpperCase() || `WH-${id.slice(-6).toUpperCase()}`;
    const dup = await d1Query('SELECT id FROM warehouses WHERE companyId = ? AND code = ?', [user.companyId, code]);
    if (dup.length) return NextResponse.json({ error: 'Warehouse code already exists' }, { status: 409 });

    const now = new Date().toISOString();
    await d1Run(
      `INSERT INTO warehouses (id, companyId, name, code, warehouseType, location, address, manager, capacity, capacityUnit, capacityMode, warningThreshold, enforcement, currentUsage, binTracking, status, projectId, shared, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
      [id, user.companyId, name, code, warehouseType, body.location ?? null, body.address ?? null, body.manager ?? null,
       capacity, body.capacityUnit ?? 'UNITS', capacityMode, warningThreshold, enforcement, binTracking,
       body.status ?? 'ACTIVE', projectId, shared ? 1 : 0, now, now]
    );

    if (binTracking) {
      await d1Run(
        `INSERT INTO bins (id, companyId, code, name, status, warehouseId, binType) VALUES (?, ?, ?, 'Unallocated', 'ACTIVE', ?, 'GENERAL')`,
        [`bin_unalloc_${id}`, user.companyId, `UNALLOC-${id.slice(-6).toUpperCase()}`, id]
      );
    }

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'CREATE', entityType: 'warehouse', entityId: id, details: name, userId, userName, ipAddress: getClientIp(request) });

    const row = await readWarehouseSummary(user.companyId, id);
    if (!row) return NextResponse.json({ error: 'Warehouse not found after creation' }, { status: 500 });
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create warehouse' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
