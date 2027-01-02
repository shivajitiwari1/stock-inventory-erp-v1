import {tenantHandler} from '@/lib/tenantHandler';
import { MASTER_ENTITIES, MASTER_ALLOWED_FIELDS, parseMasterField } from '@/lib/masters';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';


async function runGET(request: NextRequest, context: { params: Promise<{ entity: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'view');
    const { entity } = await context.params;
    const config = Object.hasOwn(MASTER_ENTITIES,entity)?MASTER_ENTITIES[entity]:null;
    if (!config) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const rows = await d1Query(`SELECT * FROM ${config.table} WHERE companyId = ? ORDER BY name ASC`, [user.companyId]);

    // Bins: attach live usage from bin balances (current usage is automatic, never manual).
    if (entity === 'bins' && rows.length) {
      const usage = await d1Query<{ binId: string; total: number }>(
        'SELECT binId, SUM(totalQuantity) AS total FROM bin_stock WHERE companyId = ? GROUP BY binId',
        [user.companyId]
      );
      const byBin = new Map(usage.map((u) => [String(u.binId), Number(u.total)]));
      return NextResponse.json((rows as Record<string, unknown>[]).map((r) => ({ ...r, currentUsage: byBin.get(String(r.id)) ?? 0 })));
    }
    return NextResponse.json(rows);
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest, context: { params: Promise<{ entity: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'edit');
    const { entity } = await context.params;
    const config = Object.hasOwn(MASTER_ENTITIES,entity)?MASTER_ENTITIES[entity]:null;
    if (!config) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const body = await request.json();
    const fields: Record<string, unknown> = { companyId: user.companyId };
    for (const field of MASTER_ALLOWED_FIELDS[entity]) {
      if (body[field] === undefined) continue;
      const parsed = parseMasterField(field, body[field]);
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
      fields[field] = parsed.value;
    }
    for (const [key, value] of Object.entries(config.defaults)) {
      if (fields[key] === undefined) fields[key] = value;
    }
    for (const req of config.required) {
      if (!fields[req]) return NextResponse.json({ error: `${req} is required` }, { status: 400 });
    }
    if (entity === 'projects') {
      if (String(fields.name ?? '').trim().length < 2) {
        return NextResponse.json({ error: 'Project name is required' }, { status: 400 });
      }
      if (fields.startDate && fields.endDate && String(fields.endDate) < String(fields.startDate)) {
        return NextResponse.json({ error: 'Project end date cannot be before the start date' }, { status: 400 });
      }
    }

    for (const [field, table] of Object.entries(config.relations ?? {})) {
      const value = fields[field];
      if (value === undefined || value === null || value === '') continue;
      const found = await d1Query(`SELECT id FROM ${table} WHERE id = ? AND companyId = ?`, [String(value), user.companyId]);
      if (!found.length) return NextResponse.json({ error: `Unknown ${field} for this company` }, { status: 400 });
    }

    // A same-company location is not necessarily in the selected warehouse.
    if (entity === 'bins' && fields.locationId) {
      const location = await d1Query(
        'SELECT id FROM warehouse_locations WHERE id = ? AND warehouseId = ? AND companyId = ?',
        [fields.locationId, fields.warehouseId ?? null, user.companyId]
      );
      if (!location.length) return NextResponse.json({ error: 'Location must belong to the selected warehouse' }, { status: 400 });
    }

    if (config.duplicateCheck) {
      const dup = config.duplicateCheck(fields);
      if (dup) {
        const existing = await d1Query(dup.sql, dup.params);
        if (existing.length) return NextResponse.json({ error: 'Already exists' }, { status: 409 });
      }
    }

    const id = `${entity.replace(/[^a-z]/g, '').slice(0, 3)}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const columns = ['id', ...Object.keys(fields)];
    const placeholders = columns.map(() => '?').join(', ');
    await d1Run(
      `INSERT INTO ${config.table} (${columns.join(', ')}) VALUES (${placeholders})`,
      [id, ...Object.values(fields)]
    );

    const [row] = await d1Query(`SELECT * FROM ${config.table} WHERE id = ? AND companyId = ?`, [id, user.companyId]);
    return NextResponse.json(row, { status: 201 });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ER_DUP_ENTRY' || code === '23505') return NextResponse.json({ error: 'Already exists' }, { status: 409 });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
