import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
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
