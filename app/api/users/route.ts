import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { hashPassword } from '@/lib/auth';

interface UserRow extends RowDataPacket { id: string; permissions: string | null }

function parseUser(row: UserRow) {
  return {
    ...row,password:undefined,
    permissions: row.permissions ? JSON.parse(row.permissions) : {},
  };
}

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query<UserRow>('SELECT u.id,u.email,u.name,u.role,u.permissions,u.status,u.createdAt,u.lastLogin FROM users u JOIN company_memberships m ON m.userId=u.id AND m.companyId=u.companyId WHERE u.companyId=? ORDER BY u.createdAt DESC', [user.companyId]);
    return NextResponse.json({ users: rows.map(parseUser) });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
  }
}

async function runPOST(request: NextRequest) {
  try {
    const caller = await getAuthUser(request);
    const body = await request.json();

    if (!body.password || body.password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
    }
    if (!body.name || !body.email) {
      return NextResponse.json({ error: 'name and email are required' }, { status: 400 });
    }

    // Only an ADMIN may create another ADMIN (no privilege escalation).
    const role = typeof body.role === 'string' && body.role ? body.role : 'STAFF';
    if (/ADMIN|PLATFORM/i.test(role) || !/^[A-Z_0-9]{1,50}$/.test(role)) {
      return NextResponse.json({ error: 'Administrator roles are protected' }, { status: 403 });
    }

    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const now = new Date().toISOString();
    const permissions = JSON.stringify(body.permissions || {});
    const hashedPassword = await hashPassword(body.password);

    const created = await withTransaction(async (conn) => {
      const [dup] = await conn.query('SELECT id FROM users WHERE email = ?', [body.email]);
      if ((dup as unknown[]).length) {
        throw Object.assign(new Error('Email already exists'), { status: 409 });
      }

      await conn.query(
        `INSERT INTO users (id, companyId, name, email, password, role, status, createdAt, lastLogin, updatedAt, permissions, mustChangePassword)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [id, caller.companyId, body.name, String(body.email).toLowerCase().trim(), hashedPassword, role, body.status==='INACTIVE'?'INACTIVE':'ACTIVE', now, null, now, permissions]
      );

      await conn.query(
        `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
        [`mem_${id}`, caller.companyId, id, role, permissions]
      );

      const [row] = await conn.query<UserRow[]>('SELECT * FROM users WHERE id = ? AND companyId = ?', [id, caller.companyId]);
      return row[0];
    });

    return NextResponse.json(parseUser(created), { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
