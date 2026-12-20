/**
 * Read-only API audit: hits every GET endpoint (platform + company + public)
 * against a running server and reports non-2xx/3xx responses (5xx = SQL bug).
 *
 * Run: node tests/web/api-read-audit.mjs
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const base = process.env.PROD_BASE ?? 'http://127.0.0.1:3000';
const td = JSON.parse(fs.readFileSync('storage/private/test-company.json', 'utf8'));
const company = { email: 'zz-api-audit@example.com', password: 'Audit#Pass12345' };
const schema = 'erp_tenant_acme_5ocv0_6c5bc454';
const companyId = 'co_43cce44fb8905458b7317086';
const tmpUserId = 'usr_tmp_api_audit';
const tmpMemberId = 'mem_tmp_api_audit';

const env = {};
for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].trim().replace(/^"|"$/g, '');
}

async function adminSql(query) {
  const res = await fetch('https://api.supabase.com/v1/projects/istsylxeyaslswkfbbwp/database/query', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(data).slice(0, 400));
  return data;
}
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";

let passed = 0;
let failed = 0;
const failures = [];
function record(name, status, detail, expected = []) {
  if ((status >= 200 && status < 400) || expected.includes(status)) {
    passed++;
    console.log(`PASS ${status} ${name}`);
  } else {
    failed++;
    failures.push({ name, status, detail });
    console.log(`FAIL ${status} ${name}`, detail === undefined ? '' : JSON.stringify(detail).slice(0, 300));
  }
}

// ---------- Tenant session ----------
let cookie = '';
let csrf = '';
async function tcall(url, body, method) {
  const headers = { origin: base, cookie, 'x-erp-csrf': csrf };
  let payload;
  if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method: method ?? (body === undefined ? 'GET' : 'POST'), headers, body: payload, redirect: 'manual' });
  const setCookies = res.headers.getSetCookie?.() ?? (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  const jar = new Map(cookie ? cookie.split('; ').filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }) : []);
  for (const sc of setCookies) { const pair = sc.split(';')[0]; const i = pair.indexOf('='); if (i > 0) jar.set(pair.slice(0, i), pair.slice(i + 1)); }
  cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  const type = res.headers.get('content-type') ?? '';
  const data = type.includes('json') ? await res.json().catch(() => ({})) : await res.text();
  if (data && typeof data === 'object' && data.csrf) csrf = data.csrf;
  return { status: res.status, data, headers: res.headers };
}

await adminSql(`delete from platform.sessions where actor='${tmpUserId}'`);
await adminSql(`delete from ${schema}.company_memberships where id='${tmpMemberId}' or "userId"='${tmpUserId}'`);
await adminSql(`delete from ${schema}.users where id='${tmpUserId}' or email='${company.email}'`);
const hash = await bcrypt.hash(company.password, 10);
await adminSql(`insert into ${schema}.users(id,name,email,password,role,status,permissions,"mustChangePassword","createdAt","updatedAt","sessionVersion","companyId") values ('${tmpUserId}','API Audit','${company.email}','${hash}','ADMIN','ACTIVE','{}',0,(now() at time zone 'utc'),(now() at time zone 'utc'),0,'${companyId}')`);
await adminSql(`insert into ${schema}.company_memberships(id,"companyId","userId",role,permissions,status,"createdAt","updatedAt","isCompanyAdmin") values ('${tmpMemberId}','${companyId}','${tmpUserId}','ADMIN','{}','ACTIVE',(now() at time zone 'utc'),(now() at time zone 'utc'),1)`);
const login = await tcall('/api/auth/login', { email: company.email, password: company.password });
if (login.status !== 200) {
  console.error('Tenant login failed', login.status, login.data);
  process.exit(1);
}
const cookieTenant = cookie;
csrf = login.data.csrf ?? csrf;

// Collect existing IDs
const suppliers = (await tcall('/api/suppliers')).data;
const products = (await tcall('/api/products')).data;
const warehouses = (await tcall('/api/warehouses')).data;
const users = (await tcall('/api/users')).data?.users ?? [];
const roles = (await tcall('/api/roles')).data;
const pos = await tcall('/api/po?page=1&pageSize=20');
const poRows = Array.isArray(pos.data) ? pos.data : (pos.data?.rows ?? []);
const grns = await tcall('/api/grn?page=1&pageSize=20');
const grnRows = Array.isArray(grns.data) ? grns.data : (grns.data?.rows ?? []);
const inventory = (await tcall('/api/inventory')).data;
const invRows = Array.isArray(inventory) ? inventory : (inventory?.rows ?? []);

const supplierId = suppliers[0]?.id;
const productId = products[0]?.id;
const warehouseId = warehouses[0]?.id;
const userId = users[0]?.id;
const roleId = roles[0]?.id;
const poId = poRows[0]?.id;
const grnId = grnRows[0]?.id;
const invId = invRows[0]?.id;

// ---------- Tenant GET sweep ----------
const fixed = [
  '/api/auth/me', '/api/dashboard', '/api/company/account', '/api/company/modules', '/api/company/export',
  '/api/admin/approval-policies', '/api/admin/cost-settings', '/api/admin/ocr-settings',
  '/api/admin/sequences', '/api/admin/website',
  '/api/approvals', '/api/audit-logs', '/api/consumption', '/api/contractors',
  '/api/dmr', '/api/dmr/batches', '/api/dmr/exceptions', '/api/dmr/reconciliation', '/api/dmr/reports', '/api/dmr/rows',
  '/api/gate-entries', '/api/grn', '/api/health', '/api/inventory', '/api/material-returns', '/api/mreq',
  '/api/mrn', '/api/notifications', '/api/ocr/documents', '/api/ocr/stats',
  '/api/po?page=1&pageSize=10', '/api/pr', '/api/products', '/api/purchase-returns',
  '/api/quality-inspections', '/api/quotations',
  '/api/reports?type=stock', '/api/reports?type=low-stock', '/api/reports?type=valuation', '/api/reports?type=movement',
  '/api/reservations', '/api/rfqs', '/api/roles',
  '/api/stock-adjustments', '/api/stock-counts', '/api/stock-issues', '/api/stock-ledger', '/api/stock-movements',
  '/api/stock-transfers', '/api/supplier-invoices', '/api/suppliers', '/api/supply-receipts',
  '/api/support/tickets', '/api/users', '/api/warehouses',
  ...['purchase', 'dmr', 'valuation', 'supplier', 'gst-freight', 'project', 'contractor'].map((k) => '/api/analytics/' + k),
  ...['bins', 'cost_centres', 'financial_years', 'categories', 'uoms', 'brands', 'departments', 'projects', 'branches', 'taxes', 'payment-terms', 'reason-codes'].map((e) => '/api/masters/' + e),
];
const retired = new Set(['/api/admin/cost-settings', '/api/admin/ocr-settings', '/api/admin/website']);
for (const url of fixed) {
  const res = await tcall(url);
  record(url, res.status, res.data, retired.has(url) ? [404] : []);
}

const dynamic = [
  supplierId && `/api/suppliers/${supplierId}`,
  supplierId && `/api/suppliers/${supplierId}/history`,
  productId && `/api/products/${productId}`,
  warehouseId && `/api/warehouses/${warehouseId}`,
  userId && `/api/users/${userId}`,
  roleId && `/api/roles/${roleId}`,
  poId && `/api/po/${poId}`,
  grnId && `/api/grn/${grnId}`,
  grnId && `/api/grn/${grnId}/attachments`,
  invId && `/api/inventory/${invId}`,
  '/api/roles/does-not-exist',
].filter(Boolean);
for (const url of dynamic) {
  const res = await tcall(url);
  record(url, res.status, res.data, url.includes('does-not-exist') ? [404] : []);
}

// ---------- Platform session via direct SQL ----------
const principalRows = await adminSql("select version from platform.principals where id='prn_owner'");
const version = principalRows[0]?.version ?? 1;
const token = crypto.randomBytes(32).toString('hex');
const digest = crypto.createHash('sha256').update(token).digest('hex');
const platformCsrf = crypto.createHmac('sha256', env.SESSION_SECRET).update('csrf:' + digest).digest('hex');
await adminSql(`insert into platform.sessions(digest,audience,actor,"companyId",version,epoch,expires,verified,pending,touched)
  values (${lit(digest)},'platform','prn_owner',null,${Number(version)},0,(now() at time zone 'utc')+interval '2 hours',(now() at time zone 'utc'),null,(now() at time zone 'utc'))`);

async function pcall(url, body, method) {
  const headers = { origin: base, cookie: 'erp_platform_v2=' + token, 'x-erp-csrf': platformCsrf };
  let payload;
  if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method: method ?? (body === undefined ? 'GET' : 'POST'), headers, body: payload, redirect: 'manual' });
  const type = res.headers.get('content-type') ?? '';
  const data = type.includes('json') ? await res.json().catch(() => ({})) : await res.text();
  return { status: res.status, data };
}

const testCompanyRows = await adminSql('select "companyId" from platform.registry limit 1');
const testCompanyId = testCompanyRows[0]?.companyId;

const platformPages = [
  'dashboard', 'companies', 'registrations', 'suspended', 'archived', 'modules', 'access', 'plans',
  'subscriptions', 'billing', 'support', 'demos', 'enquiries', 'website', 'branding', 'content',
  'settings', 'audit', 'backups', 'health', 'profile',
];
for (const page of platformPages) {
  const res = await pcall('/api/platform/' + page);
  record('/api/platform/' + page, res.status, res.data);
}
for (const tab of ['overview', 'dashboard', 'modules', 'subscription', 'security', 'backup']) {
  const res = await pcall(`/api/platform/companies/${testCompanyId}/${tab}`);
  record(`/api/platform/companies/{id}/${tab}`, res.status, res.data);
}
for (const url of ['/api/platform/admins', '/api/platform/audit-logs']) {
  const res = await pcall(url);
  record(url, res.status, res.data, [404]);
}

// ---------- Public GET ----------
for (const url of ['/api/public/content']) {
  const res = await fetch(base + url, { headers: { origin: base } });
  record(url, res.status, res.status >= 400 ? await res.text() : '', []);
}
{
  const res = await fetch(base + '/api/health', { headers: { origin: base } });
  record('/api/health (unauthenticated requires sign-in)', res.status, res.status >= 400 ? await res.text() : '', [401]);
}

// Cleanup platform session + temp tenant admin
await adminSql(`delete from platform.sessions where digest=${lit(digest)}`);
await adminSql(`delete from platform.sessions where actor='${tmpUserId}'`);
await adminSql(`delete from ${schema}.company_memberships where id='${tmpMemberId}' or "userId"='${tmpUserId}'`);
await adminSql(`delete from ${schema}.users where id='${tmpUserId}' or email='${company.email}'`);

console.log(`\n${passed} passed, ${failed} failed`);
if (failures.length) {
  console.log('\nFailures:');
  for (const f of failures) console.log(`- ${f.status} ${f.name}: ${JSON.stringify(f.detail).slice(0, 300)}`);
}
process.exit(failed ? 1 : 0);
