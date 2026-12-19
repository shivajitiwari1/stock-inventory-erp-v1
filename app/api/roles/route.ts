import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

interface RoleRow { id: string; permissions: string | null; isSystem: number; isAdmin: number; [key: string]: unknown }

function parseRole(row: RoleRow) {
  return {
    ...row,
    permissions: row.permissions ? JSON.parse(row.permissions) : {},
    isSystem: row.isSystem === 1,
    isAdmin: row.isAdmin === 1,
  };
}

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query<RoleRow>('SELECT * FROM roles WHERE companyId = ? ORDER BY createdAt ASC', [user.companyId]);
    return NextResponse.json(rows.map(parseRole));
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
    if (!body.name || typeof body.name !== 'string') {
      return NextResponse.json({ error: 'name is required' }, { status: 400 });
    }
    const key = body.name
      .toUpperCase()
      .replace(/\s+/g, '_')
      .replace(/[^A-Z0-9_]/g, '');

    if(/ADMIN|PLATFORM/.test(key))return NextResponse.json({error:'Reserved role'},{status:403});
    const existing = await d1Query('SELECT id FROM roles WHERE `key` = ?', [key]);
    if (existing.length > 0) {
      return NextResponse.json({ error: 'A role with this name already exists' }, { status: 409 });
    }

    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const now = new Date().toISOString();
    const permissions = JSON.stringify(body.permissions || {});

    await d1Run(
      `INSERT INTO roles (id, companyId, name, \`key\`, description, isSystem, isAdmin, permissions, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`,
      [id, user.companyId, body.name, key, body.description || '', permissions, now, now]
    );

    const [row] = await d1Query<RoleRow>('SELECT * FROM roles WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(parseRole(row), { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create role' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
