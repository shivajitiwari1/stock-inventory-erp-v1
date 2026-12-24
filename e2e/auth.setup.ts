import fs from 'node:fs';
import crypto from 'node:crypto';
import { test as setup } from '@playwright/test';

/**
 * Seeds an authenticated browser state without hitting the login rate limit.
 * A short-lived tenant session is minted directly in the QA database (the
 * browser is still a real browser; only the cookie is prepared).
 *
 * Credential-free login itself is covered by the earlier executed run
 * (QA_COMPANY_ADMIN_EMAIL / QA_COMPANY_ADMIN_PASSWORD) - see the E2E report.
 */
setup('authenticate', async () => {
  const {
    SUPABASE_ACCESS_TOKEN, QA_COMPANY_ID, QA_TENANT_SCHEMA,
  } = process.env;
  const companyId = QA_COMPANY_ID || 'co_43cce44fb8905458b7317086';
  const schema = QA_TENANT_SCHEMA || 'erp_tenant_acme_5ocv0_6c5bc454';
  if (!SUPABASE_ACCESS_TOKEN) throw new Error('SUPABASE_ACCESS_TOKEN is required for the E2E auth setup');

  const adminSql = async (query: string) => {
    const res = await fetch('https://api.supabase.com/v1/projects/istsylxeyaslswkfbbwp/database/query', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(JSON.stringify(data).slice(0, 400));
    return data as Array<Record<string, unknown>>;
  };
  const lit = (value: string) => "'" + String(value).replace(/'/g, "''") + "'";

  const [reg] = await adminSql(`select epoch from platform.registry where "companyId"=${lit(companyId)}`);
  // Maker-checker flows need two distinct active company-admin identities. The
  // membership row must agree with users.role/status and flag the admin flag.
  const admins = await adminSql(
    `select u.id, u."sessionVersion"
       from ${schema}.users u
       join ${schema}.company_memberships m
         on m."userId" = u.id and m."companyId" = u."companyId"
        and m.role = u.role and m.status = 'ACTIVE'
      where u.role = 'ADMIN' and u.status = 'ACTIVE' and m."isCompanyAdmin" = 1
      order by u.id asc limit 2`
  );
  if (admins.length < 2) throw new Error('E2E requires at least two active ADMIN users (maker and checker)');

  const mint = async (user: Record<string, unknown>, stateFile: string, csrfFile: string) => {
    const token = crypto.randomBytes(32).toString('hex');
    const digest = crypto.createHash('sha256').update(token).digest('hex');
    await adminSql(
      `insert into platform.sessions(digest,audience,actor,"companyId",version,epoch,expires,verified,pending,touched)
       values (${lit(digest)},'tenant',${lit(String(user.id))},${lit(companyId)},${Number(user.sessionVersion)},${Number(reg.epoch)},(now() at time zone 'utc')+interval '2 hours',(now() at time zone 'utc'),null,(now() at time zone 'utc'))`
    );
    const csrf = crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update('csrf:' + digest).digest('hex');
    fs.writeFileSync(csrfFile, csrf);
    fs.writeFileSync(stateFile, JSON.stringify({
      cookies: [{
        name: 'erp_tenant_v2',
        value: token,
        domain: '127.0.0.1',
        path: '/',
        expires: Math.floor(Date.now() / 1000) + 7200,
        httpOnly: true,
        secure: false,
        sameSite: 'Strict',
      }],
      origins: [],
    }, null, 2));
  };

  fs.mkdirSync('playwright/.auth', { recursive: true });
  await mint(admins[0], 'playwright/.auth/admin.json', 'playwright/.auth/csrf.txt');
  await mint(admins[1], 'playwright/.auth/approver.json', 'playwright/.auth/csrf-approver.txt');
});
