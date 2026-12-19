import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

interface RoleRow { id: string; permissions: string | null; isSystem: number; isAdmin: number; [key: string]: unknown }

function parseRole(row: RoleRow) {
  return {
    ...row,
    permissions: row.permissions ? JSON.parse(row.permissions) : {},
    isSystem: row.isSystem === 1,
    isAdmin: row.isAdmin === 1,
  };
}

function errorResponse(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status) return NextResponse.json({ error: (error as Error).message }, { status });
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [row] = await d1Query<RoleRow>('SELECT * FROM roles WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!row) {
      return NextResponse.json({ error: 'Role not found' }, { status: 404 });
    }
    return NextResponse.json(parseRole(row));
  } catch (error) {
    return errorResponse(error);
  }
}

async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const [existing] = await d1Query<RoleRow>('SELECT * FROM roles WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if(existing?.isAdmin)return NextResponse.json({error:'Protected role'},{status:403});
    if (!existing) {
      return NextResponse.json({ error: 'Role not found' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const name = body.name ?? existing.name;
    const description = body.description ?? existing.description;
    const permissions =
      body.permissions !== undefined
        ? JSON.stringify(body.permissions)
        : existing.permissions;

    await d1Run(
      `UPDATE roles SET name = ?, description = ?, permissions = ?, updatedAt = ? WHERE id = ? AND companyId = ?`,
      [name, description, permissions, now, id, user.companyId]
    );

    const [updated] = await d1Query<RoleRow>('SELECT * FROM roles WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(parseRole(updated));
  } catch (error) {
    return errorResponse(error);
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [role] = await d1Query<RoleRow>('SELECT * FROM roles WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!role) {
      return NextResponse.json({ error: 'Role not found' }, { status: 404 });
    }
    if (role.isSystem === 1) {
      return NextResponse.json({ error: 'System roles cannot be deleted' }, { status: 403 });
    }
    await d1Run('DELETE FROM roles WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ message: 'Role deleted successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
