import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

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

    const existing = await d1Query<Record<string, unknown>>('SELECT * FROM warehouses WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (existing.length === 0) {
      return NextResponse.json({ error: 'Warehouse not found' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const current = existing[0];

    const name         = body.name         ?? current.name;
    const location     = body.location     ?? current.location;
    const address      = body.address      ?? current.address;
    const manager      = body.manager      ?? current.manager;
    const capacity     = body.capacity     ?? current.capacity;
    const currentUsage = body.currentUsage ?? current.currentUsage;
    const status       = body.status       ?? current.status;

    // When reactivating a warehouse, clear the archivedAt timestamp
    const archivedAt = body.status === 'ACTIVE' ? null : (body.archivedAt ?? current.archivedAt ?? null);

    await d1Run(
      `UPDATE warehouses
       SET name = ?, location = ?, address = ?, manager = ?, capacity = ?, currentUsage = ?, status = ?, archivedAt = ?, updatedAt = ?
       WHERE id = ? AND companyId = ?`,
      [name, location, address, manager, capacity, currentUsage, status, archivedAt, now, id, user.companyId]
    );

    const updated = await d1Query('SELECT * FROM warehouses WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(updated[0]);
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

    const archived = await d1Query('SELECT * FROM warehouses WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(archived[0]);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to archive warehouse' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
