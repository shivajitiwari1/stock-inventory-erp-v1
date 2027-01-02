/**
 * Real-browser test of the full company lifecycle:
 *   Super Admin login -> public company registration -> Super Admin approval
 *   (provisions the company schema) -> company admin login.
 * Records video, trace and screenshots under tests/artifacts/company-flow/.
 *
 * Run (dev server on :3000 or BASE_URL): node tests/web/company-flow.spec.mjs
 */
import fs from 'fs';
import path from 'path';
import pg from 'pg';
import { chromium } from 'playwright';
import { totp } from '../helpers/totp.mjs';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const artifacts = path.resolve('tests/artifacts/company-flow');
fs.mkdirSync(artifacts, { recursive: true });

const env = {};
for (const file of ['.env.local', '.env']) {
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && !line.trim().startsWith('#') && env[m[1]] === undefined) env[m[1]] = m[2].trim();
  }
}

const stamp = Date.now().toString(36).slice(-5).toUpperCase();
const company = {
  name: `Acme Traders ${stamp}`,
  code: `ACME-${stamp}`,
  adminName: 'Acme Admin',
  email: `acme.${stamp.toLowerCase()}@example.com`,
  password: `Acme#${stamp}a1`,
};
fs.mkdirSync('storage/private', { recursive: true });
fs.writeFileSync('storage/private/test-company.json', JSON.stringify(company, null, 1));

const totpSecret = JSON.parse(fs.readFileSync('storage/private/platform-totp.json', 'utf8')).secret;

let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: artifacts } });
await context.tracing.start({ screenshots: true, snapshots: true });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) pageErrors.push(m.text()); });
page.on('response', async (res) => {
  const u = res.url();
  if (u.includes('/api/') && res.request().method() !== 'GET') {
    const body = await res.text().catch(() => '');
    console.log(`API ${res.request().method()} ${u.replace(base, '')} -> ${res.status()} ${body.slice(0, 200)}`);
  }
});

try {
  // ---- 1. Super Admin login ----
  await page.goto(base + '/super-admin/login', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await page.fill('input[name="email"]', env.ADMIN_BOOTSTRAP_EMAIL);
  await page.fill('input[name="password"]', env.ADMIN_BOOTSTRAP_PASSWORD);
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.locator('input[name="code"]').waitFor({ timeout: 20000 });
  await page.fill('input[name="code"]', totp(totpSecret));
  await page.getByRole('button', { name: /Verify code/ }).click();
  await page.waitForURL('**/super-admin/dashboard', { timeout: 30000 });
  check('super admin signed in', true);

  // ---- 2. Public registration ----
  await page.goto(base + '/register', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.fill('#r-company', company.name);
  await page.getByLabel('Company code').fill(company.code);
  await page.fill('#r-project', `${company.name} Phase 1`);
  await page.fill('#r-type', 'Private Limited');
  await page.fill('#r-industry', 'Trading');
  await page.fill('#r-country', 'India');
  await page.fill('#r-address', '12 Market Road, Pune');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.fill('#r-admin', company.adminName);
  await page.fill('#r-email', company.email);
  await page.fill('#r-mobile', '9876543210');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.locator('button:has-text("Starter")').first().click();
  await page.fill('#r-pw', company.password);
  await page.fill('#r-pw2', company.password);
  await page.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: /Submit registration/ }).click();
  await page.getByText('Registration received').waitFor({ timeout: 30000 });
  check('company registration submitted', true);
  await page.screenshot({ path: path.join(artifacts, '01-registration-received.png') });

  // ---- 3. Super Admin approval ----
  await page.goto(base + '/super-admin/registrations', { waitUntil: 'networkidle' });
  const row = page.locator('tr', { hasText: company.code }).first();
  await row.waitFor({ timeout: 20000 });
  await row.getByRole('button', { name: 'Verify and approve' }).click();
  await page.fill('input[name="confirm"]', company.code);
  await page.fill('textarea[name="reason"]', 'Automated E2E verification - synthetic company');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await page.getByText(/approved|Provisioned|completed/i).first().waitFor({ timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(artifacts, '02-approved.png'), fullPage: true });

  // ---- 4. Verify the tenant schema exists and is company-named ----
  const client = new pg.Client({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  const { rows: schemas } = await client.query("select nspname from pg_namespace where nspname like 'erp_tenant_%' order by 1");
  const expected = schemas.find((s) => s.nspname.includes(company.code.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)));
  check('tenant schema created with company name', !!expected, schemas.map((s) => s.nspname));
  if (expected) {
    const { rows: marker } = await client.query(`select tenant, namespace, "schemaVersion" from "${expected.nspname}".tenant_marker`);
    check('tenant marker present (schemaVersion 23)', marker[0]?.schemaVersion === 23, marker);
    const { rows: tbl } = await client.query(`select count(*)::int n from information_schema.tables where table_schema='${expected.nspname}'`);
    check('tenant schema has the full table set', tbl[0].n >= 80, tbl[0].n);
    const { rows: projects } = await client.query(`select code, name, "isDefault" from "${expected.nspname}".projects order by "createdAt"`);
    check('registration project provisioned as the initial project',
      projects.length === 1 && projects[0].name === `${company.name} Phase 1` && projects[0].isDefault === 1,
      projects);
  }
  const { rows: reg } = await client.query('select provisioning from platform.registry order by "companyId" desc limit 1');
  check('registry marked READY', reg[0]?.provisioning === 'READY', reg);
  await client.end();

  // ---- 5. Company admin login ----
  await page.goto(base + '/login', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.fill('input[type="email"]', company.email);
  await page.fill('input[type="password"]', company.password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(artifacts, '03-company-login.png'), fullPage: true });
  check('company admin signed in', !page.url().includes('/login'), page.url());

  check('no browser runtime errors', pageErrors.length === 0, pageErrors.slice(0, 5));
} catch (e) {
  failed++;
  console.log('FAIL unexpected:', e.message);
  await page.screenshot({ path: path.join(artifacts, '99-error.png'), fullPage: true }).catch(() => {});
} finally {
  await context.tracing.stop({ path: path.join(artifacts, 'trace.zip') });
  await context.close();
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
console.log('artifacts:', artifacts);
process.exit(failed ? 1 : 0);
