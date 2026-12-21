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
  const [admin] = await adminSql(`select id, "sessionVersion" from ${schema}.users where role='ADMIN' limit 1`);
  const token = crypto.randomBytes(32).toString('hex');
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  await adminSql(
    `insert into platform.sessions(digest,audience,actor,"companyId",version,epoch,expires,verified,pending,touched)
     values (${lit(digest)},'tenant',${lit(String(admin.id))},${lit(companyId)},${Number(admin.sessionVersion)},${Number(reg.epoch)},(now() at time zone 'utc')+interval '2 hours',(now() at time zone 'utc'),null,(now() at time zone 'utc'))`
  );

  const csrf = crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update('csrf:' + digest).digest('hex');
  fs.mkdirSync('playwright/.auth', { recursive: true });
  fs.writeFileSync('playwright/.auth/csrf.txt', csrf);
  fs.writeFileSync('playwright/.auth/admin.json', JSON.stringify({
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
});
