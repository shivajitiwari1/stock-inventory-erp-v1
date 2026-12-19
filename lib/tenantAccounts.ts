import type { Pool, RowDataPacket } from '@/lib/sql-types';
import { query, tenantDB } from './controlDb';
import { companySQL } from './session';
import { verifyPassword } from './auth';

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isEmail(value: string): boolean {
  return value.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}

export async function activeCompanies(): Promise<RowDataPacket[]> {
  return query<RowDataPacket>(companySQL);
}

export async function companyByCode(code: string): Promise<RowDataPacket | null> {
  const [company] = await query<RowDataPacket>(companySQL + ' and upper(c.code)=upper(?)', [code.trim()]);
  return company ?? null;
}

async function lookupUser(db: Pool, companyId: string, email: string): Promise<RowDataPacket | null> {
  const [user] = await query<RowDataPacket>(
    "select u.* from users u join company_memberships m on m.companyId=u.companyId and m.userId=u.id and m.role=u.role where u.email=? and u.companyId=? and m.status='ACTIVE' and u.status='ACTIVE' and (u.role<>'ADMIN' or m.isCompanyAdmin=1)",
    [email, companyId],
    db
  );
  return user ?? null;
}

export type TenantAccount = {
  company: RowDataPacket;
  db: Pool;
  user: RowDataPacket;
};

/** Runs fn over items with bounded concurrency. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor++;
      if (index >= items.length) return;
      out[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Resolve a tenant account server-side. When no company code is supplied,
 * active memberships across active tenants are checked and the password is
 * verified for each matching email. Ambiguous matches are rejected.
 */
export async function resolveTenantLogin(
  email: string,
  password: string,
  companyCode?: string
): Promise<{ account: TenantAccount | null; ambiguous: boolean }> {
  if (typeof companyCode === 'string' && companyCode.trim()) {
    const company = await companyByCode(companyCode);
    if (!company) return { account: null, ambiguous: false };
    const db = await tenantDB(company.id, company.namespace);
    const user = await lookupUser(db, company.id, email);
    if (!user || !(await verifyPassword(password, user.password))) return { account: null, ambiguous: false };
    return { account: { company, db, user }, ambiguous: false };
  }

  const companies = await activeCompanies();
  const matches: TenantAccount[] = [];
  let unavailable = 0;
  await mapLimit(companies, 4, async (company) => {
    try {
      const db = await tenantDB(company.id, company.namespace);
      const user = await lookupUser(db, company.id, email);
      if (user && (await verifyPassword(password, user.password))) {
        matches.push({ company, db, user });
      }
    } catch {
      unavailable += 1;
      console.error('Tenant login lookup unavailable', company.code);
    }
  });
  if (matches.length === 0 && companies.length > 0 && unavailable === companies.length) {
    throw new Error('Tenant directory unavailable');
  }
  if (matches.length === 0) return { account: null, ambiguous: false };
  if (matches.length > 1) return { account: null, ambiguous: true };
  return { account: matches[0], ambiguous: false };
}

/** All active tenant accounts matching an email (used for password recovery). */
export async function findTenantAccountsByEmail(email: string): Promise<TenantAccount[]> {
  const companies = await activeCompanies();
  const matches: TenantAccount[] = [];
  let unavailable = 0;
  await mapLimit(companies, 4, async (company) => {
    try {
      const db = await tenantDB(company.id, company.namespace);
      const user = await lookupUser(db, company.id, email);
      if (user) matches.push({ company, db, user });
    } catch {
      unavailable += 1;
      console.error('Password recovery lookup unavailable', company.code);
    }
  });
  if (matches.length === 0 && companies.length > 0 && unavailable === companies.length) {
    throw new Error('Tenant directory unavailable');
  }
  return matches;
}

export async function findPasswordResetByToken(tokenHash: string, companyCode?: string): Promise<{
  company: RowDataPacket;
  db: Pool;
  reset: RowDataPacket;
} | null> {
  const lookup = async (company: RowDataPacket) => {
    const db = await tenantDB(company.id, company.namespace);
    const [reset] = await query<RowDataPacket>(
      'select id, userId from password_resets where tokenHash=? and usedAt is null and expiresAt>utc_timestamp() limit 1',
      [tokenHash],
      db
    );
    return reset ? { company, db, reset } : null;
  };
  if (typeof companyCode === 'string' && companyCode.trim()) {
    const company = await companyByCode(companyCode);
    return company ? lookup(company) : null;
  }
  const companies = await activeCompanies();
  for (const company of companies) {
    try {
      const found = await lookup(company);
      if (found) return found;
    } catch {
      console.error('Password reset lookup unavailable', company.code);
    }
  }
  return null;
}
