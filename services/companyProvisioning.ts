import { PoolConnection, RowDataPacket } from '@/lib/sql-types';
import { newId } from './stockService';

export interface ProvisionInput {
  immutableId?: string;
  name: string;
  code?: string;
  plan?: string;
  gstin?: string | null;
  address?: string | null;
  country?: string;
  city?: string | null;
  state?: string | null;
  adminName: string;
  adminEmail: string;
  passwordHash: string;
  mustChangePassword?: boolean;
  modules?: string[];
  ocrEnabled?: boolean;
}

export interface ProvisionResult {
  companyId: string;
  companyCode: string;
  userId: string;
  warehouseId: string;
}

function slugCode(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'COMPANY';
}

/**
 * Company provisioning service - creates the company, its first administrator,
 * a default warehouse and module/OCR settings inside ONE transaction.
 * Callers must pass an open transaction connection.
 */
export async function provisionCompany(conn: PoolConnection, input: ProvisionInput): Promise<ProvisionResult> {
  const baseCode = (input.code ?? slugCode(input.name)).toUpperCase().slice(0, 40);
  let companyCode = baseCode;
  for (let i = 2; ; i++) {
    const [rows] = await conn.query<RowDataPacket[]>('SELECT id FROM companies WHERE code = ?', [companyCode]);
    if (!rows.length) break;
    companyCode = `${baseCode.slice(0, 36)}-${i}`;
    if (i > 50) throw Object.assign(new Error('Could not allocate a company code'), { status: 409 });
  }
  const companyId = input.immutableId ?? `company_${companyCode.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

  const [existingEmail] = await conn.query<RowDataPacket[]>('SELECT id FROM users WHERE email = ?', [input.adminEmail.toLowerCase()]);
  if (existingEmail.length) throw Object.assign(new Error('A user with this email already exists'), { status: 409 });

  const now = new Date().toISOString();
  await conn.query(
    `INSERT INTO companies (id, code, name, gstin, address, city, state, country, status, plan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
    [companyId, companyCode, input.name, input.gstin ?? null, input.address ?? null,
     input.city ?? null, input.state ?? null, input.country ?? 'India', input.plan ?? 'FREE']
  );

  const userId = newId('usr');
  await conn.query(
    `INSERT INTO users (id, companyId, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, 'ADMIN', 'ACTIVE', '{}', ?, ?, ?)`,
    [userId, companyId, input.adminName, input.adminEmail.toLowerCase(), input.passwordHash,
     input.mustChangePassword ? 1 : 0, now, now]
  );
  await conn.query(
    `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status, isCompanyAdmin)
     VALUES (?, ?, ?, 'ADMIN', '{}', 'ACTIVE', 1)`,
    [newId('mem'), companyId, userId]
  );

  const warehouseId = newId('wh');
  await conn.query(
    `INSERT INTO warehouses (id, companyId, name, location, address, manager, capacity, currentUsage, status, createdAt, updatedAt)
     VALUES (?, ?, 'Main Warehouse', ?, ?, ?, 0, 0, 'ACTIVE', ?, ?)`,
    [warehouseId, companyId, input.city ?? '', input.address ?? '', input.adminName, now, now]
  );

  // Module entitlements (only implemented modules are ever enabled).
  for (const moduleKey of input.modules ?? []) {
    await conn.query(
      'INSERT INTO company_modules (id, companyId, moduleKey, enabled) VALUES (?, ?, ?, 1) ON CONFLICT ("companyId", "moduleKey") DO UPDATE SET enabled = 1',
      [newId('mod'), companyId, moduleKey]
    );
  }

  await conn.query(
    `INSERT INTO ocr_settings (companyId, enabled) VALUES (?, ?)
     ON CONFLICT ("companyId") DO UPDATE SET enabled = EXCLUDED.enabled`,
    [companyId, input.ocrEnabled ? 1 : 0]
  );

  return { companyId, companyCode, userId, warehouseId };
}
