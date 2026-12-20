import { randomBytes } from 'node:crypto';
import { query } from '@/lib/controlDb';
import type { PoolConnection } from '@/lib/sql-types';
import { provisionCompany } from './companyProvisioning';

export const SCHEMA_VERSION = 23;

/** Human-readable tenant schema suffix: company slug + random suffix. */
export function tenantSlug(companyCode: string): string {
  return (companyCode || 'company')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24) || 'company';
}

export function newNamespace(companyCode: string): string {
  return `${tenantSlug(companyCode)}_${randomBytes(4).toString('hex')}`;
}

/**
 * Creates the company schema (erp_tenant_<namespace>) via the SECURITY DEFINER
 * platform.provision_tenant() function. Runs in the caller's transaction so a
 * later failure rolls the whole provisioning back atomically.
 */
export async function provisionTenantSchema(conn: PoolConnection, companyId: string, namespace: string): Promise<string> {
  const schema = 'erp_tenant_' + namespace;
  await query('select provision_tenant(?,?,?)', [schema, companyId, namespace], conn);
  return schema;
}

export type TenantBootstrapInput = {
  companyId: string;
  companyCode: string;
  companyName: string;
  adminName: string;
  adminEmail: string;
  passwordHash: string;
  plan: string;
  modules: string[];
  gstin?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
};

/** Creates the first admin user, warehouse, roles and module rows inside the new tenant schema. */
export async function bootstrapTenant(conn: PoolConnection, companyId: string, namespace: string, input: TenantBootstrapInput): Promise<void> {
  const tenantConn = conn.withSchema('erp_tenant_' + namespace);
  const [marker] = await query<{ tenant: string; namespace: string; schemaVersion: number }>(
    'select tenant,namespace,schemaVersion from tenant_marker limit 1', [], tenantConn);
  if (marker?.tenant !== companyId || marker?.namespace !== namespace) throw new Error('Tenant marker mismatch');
  await provisionCompany(tenantConn, {
    immutableId: input.companyId,
    code: input.companyCode,
    name: input.companyName,
    adminName: input.adminName,
    adminEmail: input.adminEmail,
    passwordHash: input.passwordHash,
    mustChangePassword: false,
    plan: input.plan,
    gstin: input.gstin,
    address: input.address,
    city: input.city,
    country: input.country ?? undefined,
    modules: input.modules,
    ocrEnabled: true,
  });
  for (const role of ['ADMIN', 'STAFF']) {
    await tenantConn.query(
      `INSERT INTO roles (id, companyId, name, key, isAdmin, isSystem, createdAt, updatedAt)
       VALUES (uuid(), ?, ?, ?, ?, 1, utc_timestamp(), utc_timestamp())`,
      [input.companyId, role === 'ADMIN' ? 'Company Administrator' : 'Staff', role, role === 'ADMIN' ? 1 : 0]
    );
  }
}
