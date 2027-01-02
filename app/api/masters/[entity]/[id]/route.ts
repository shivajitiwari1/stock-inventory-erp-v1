import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { context as tenantContext } from '@/lib/controlDb';
import { MASTER_ENTITIES, MASTER_ALLOWED_FIELDS, parseMasterField } from '@/lib/masters';

type RouteContext = { params: Promise<{ entity: string; id: string }> };

async function runPUT(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'edit');
    const { entity, id } = await context.params;
    const config = Object.hasOwn(MASTER_ENTITIES,entity)?MASTER_ENTITIES[entity]:null;
    if (!config) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const [existing] = await d1Query<Record<string, unknown>>(`SELECT * FROM ${config.table} WHERE id = ? AND companyId = ?`, [id, user.companyId]);
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const body = await request.json();
    const updates: Record<string, unknown> = {};
    for (const field of MASTER_ALLOWED_FIELDS[entity]) {
      if (body[field] === undefined) continue;
      const parsed = parseMasterField(field, body[field]);
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
      updates[field] = parsed.value;
    }
    if (!Object.keys(updates).length) return NextResponse.json({ error: 'No fields to update' }, { status: 400 });

    for (const [field, table] of Object.entries(config.relations ?? {})) {
      const value = updates[field] !== undefined ? updates[field] : existing[field];
      if (value === undefined || value === null || value === '') continue;
      const found = await d1Query(`SELECT id FROM ${table} WHERE id = ? AND companyId = ?`, [String(value), user.companyId]);
      if (!found.length) return NextResponse.json({ error: `Unknown ${field} for this company` }, { status: 400 });
    }

    const warehouseId = updates.warehouseId !== undefined ? updates.warehouseId : existing.warehouseId;
    const warehouseChanged = String(warehouseId ?? '') !== String(existing.warehouseId ?? '');
    if (entity === 'bins') {
      // Changing this ownership would reattribute balances to another warehouse
      // without a stock transaction, or detach immutable ledger history.
      if (warehouseChanged) {
        const held = await d1Query(
          'SELECT 1 FROM bin_stock WHERE binId = ? AND companyId = ? AND totalQuantity <> 0 LIMIT 1',
          [id, user.companyId]
        );
        if (held.length) return NextResponse.json({ error: 'Bin still holds stock. Move or adjust stock before changing its warehouse.' }, { status: 409 });
        const history = await d1Query(
          'SELECT 1 FROM stock_ledger WHERE binId = ? AND companyId = ? LIMIT 1',
          [id, user.companyId]
        );
        if (history.length) return NextResponse.json({ error: 'Bin is referenced by stock history and cannot change warehouse.' }, { status: 409 });
      }
      const locationId = updates.locationId !== undefined ? updates.locationId : existing.locationId;
      const locationChanged = String(locationId ?? '') !== String(existing.locationId ?? '');
      if ((warehouseChanged || locationChanged) && locationId) {
        const location = await d1Query(
          'SELECT id FROM warehouse_locations WHERE id = ? AND warehouseId = ? AND companyId = ?',
          [locationId, warehouseId ?? null, user.companyId]
        );
        if (!location.length) return NextResponse.json({ error: 'Location must belong to the selected warehouse' }, { status: 400 });
      }
    } else if (entity === 'warehouse-locations' && warehouseChanged) {
      // Moving the parent must not invalidate the warehouse of any child bin.
      const children = await d1Query(
        'SELECT 1 FROM bins WHERE locationId = ? AND companyId = ? LIMIT 1',
        [id, user.companyId]
      );
      if (children.length) return NextResponse.json({ error: 'Location has bins. Reassign them before changing its warehouse.' }, { status: 409 });
    } else if (entity === 'projects') {
      if (updates.name !== undefined && String(updates.name ?? '').trim().length < 2) {
        return NextResponse.json({ error: 'Project name is required' }, { status: 400 });
      }
      const startDate = updates.startDate !== undefined ? updates.startDate : existing.startDate;
      const endDate = updates.endDate !== undefined ? updates.endDate : existing.endDate;
      if (startDate && endDate && String(endDate) < String(startDate)) {
        return NextResponse.json({ error: 'Project end date cannot be before the start date' }, { status: 400 });
      }
      if (updates.status === 'ACTIVE' && existing.status !== 'ACTIVE') {
        const [count] = await d1Query<{ n: number }>(
          "SELECT COUNT(*) AS n FROM projects WHERE companyId = ? AND status = 'ACTIVE'",
          [user.companyId]
        );
        const limit = Math.max(1, Number(tenantContext().terms?.projectLimit ?? 1));
        if (Number(count?.n ?? 0) >= limit) {
          return NextResponse.json({ error: 'Plan project limit reached' }, { status: 409 });
        }
      } else if (updates.status && updates.status !== 'ACTIVE' && existing.status === 'ACTIVE') {
        const others = await d1Query(
          "SELECT id FROM projects WHERE companyId = ? AND id <> ? AND status = 'ACTIVE' LIMIT 1",
          [user.companyId, id]
        );
        if (!others.length) {
          return NextResponse.json({ error: 'At least one active project is required' }, { status: 409 });
        }
      }
    }

    const sets = Object.keys(updates).map((k) => `${k} = ?`).join(', ');
    await d1Run(
      `UPDATE ${config.table} SET ${sets} WHERE id = ? AND companyId = ?`,
      [...Object.values(updates), id, user.companyId]
    );

    const [row] = await d1Query(`SELECT * FROM ${config.table} WHERE id = ? AND companyId = ?`, [id, user.companyId]);
    return NextResponse.json(row);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ER_DUP_ENTRY' || code === '23505') return NextResponse.json({ error: 'Already exists' }, { status: 409 });
    return handleApiError(err);
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'delete');
    const { entity, id } = await context.params;
    const config = Object.hasOwn(MASTER_ENTITIES,entity)?MASTER_ENTITIES[entity]:null;
    if (!config) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const [existing] = await d1Query(`SELECT id FROM ${config.table} WHERE id = ? AND companyId = ?`, [id, user.companyId]);
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    if (entity === 'projects') {
      const otherActive = await d1Query(
        "SELECT id FROM projects WHERE companyId = ? AND id <> ? AND status = 'ACTIVE' LIMIT 1",
        [user.companyId, id]
      );
      if (!otherActive.length) {
        return NextResponse.json({ error: 'At least one active project is required' }, { status: 409 });
      }
    }

    for (const check of config.archiveChecks ?? []) {
      const hit = await d1Query(check.sql, [id, user.companyId]);
      if (hit.length) return NextResponse.json({ error: check.error }, { status: 409 });
    }

    // Soft-archive: referenced masters must never be hard-deleted.
    await d1Run(`UPDATE ${config.table} SET status = 'INACTIVE' WHERE id = ? AND companyId = ?`, [id, user.companyId]);
    return NextResponse.json({ message: 'Archived' });
  } catch (err) {
    return handleApiError(err);
  }
}

export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
