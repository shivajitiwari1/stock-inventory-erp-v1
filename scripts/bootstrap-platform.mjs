/**
 * Bootstraps the minimum platform data on an empty Supabase database:
 *  - the Super Admin principal (from ADMIN_BOOTSTRAP_EMAIL/PASSWORD)
 *  - core policies
 *  - one published starter plan (needed for company registration)
 *
 * Idempotent. Runs through the Management API (SUPABASE_ACCESS_TOKEN) or a
 * direct MIGRATION_DATABASE_URL when available.
 * Usage: node scripts/bootstrap-platform.mjs
 */
import fs from 'fs';
import path from 'path';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const ROOT = process.cwd();
for (const file of ['.env.local', '.env']) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

const email = (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD || '';
if (!email || password.length < 12) {
  console.error('ADMIN_BOOTSTRAP_EMAIL and a strong ADMIN_BOOTSTRAP_PASSWORD (12+ chars) are required');
  process.exit(1);
}

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = new URL(process.env.SUPABASE_URL).hostname.split('.')[0];
async function run(sql) {
  if (process.env.MIGRATION_DATABASE_URL && process.argv.includes('--pg')) {
    const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try { return (await client.query(sql)).rows; } finally { await client.end(); }
  }
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  if (!res.ok) throw new Error(`API SQL failed (${res.status}): ${(await res.text()).slice(0, 400)}`);
  const body = await res.json().catch(() => null);
  return body === null ? [] : Array.isArray(body) ? body : [body];
}

const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;
const passwordHash = await bcrypt.hash(password, 12);

const modules = [
  'dashboard', 'masters', 'users', 'backup', 'support', 'notifications', 'approvals', 'warehouses',
  'inventory', 'suppliers', 'mreq', 'pr', 'rfq', 'po', 'grn', 'mrn', 'gate-entry', 'quality', 'mis',
  'mrtn', 'transfers', 'adjustments', 'counts', 'purchase-returns', 'invoices', 'dmr', 'reports', 'ocr',
];
const terms = {
  name: 'Starter', planKey: 'STARTER', currency: 'INR', monthlyPrice: '2999.00', annualPrice: '29990.00',
  gstPercent: '18', trialDays: 14, modulesJson: JSON.stringify(modules), featuresJson: JSON.stringify(modules),
  userLimit: 5, warehouseLimit: 2, projectLimit: 10, storageLimitMb: 800, ocrPageLimit: 200, supportTier: 'Standard',
};

await run(`SET search_path TO platform;
INSERT INTO principals (id, name, email, password, active, version)
VALUES ('prn_owner', 'Platform Owner', ${lit(email)}, ${lit(passwordHash)}, 1, 1)
ON CONFLICT (email) DO NOTHING;
INSERT INTO policies (name, value) VALUES ('registration', 'open') ON CONFLICT (name) DO NOTHING;
INSERT INTO policies (name, value) VALUES ('backupInterval', '1') ON CONFLICT (name) DO NOTHING;
INSERT INTO versions (id, "planKey", terms, state, created) VALUES ('ver_starter_v1', 'STARTER', ${lit(JSON.stringify(terms))}, 'PUBLISHED', now() at time zone 'utc')
ON CONFLICT (id) DO NOTHING;
INSERT INTO site_plans (id, "planKey", name, tagline, "monthlyPrice", "annualPrice", currency, "gstPercent", "userLimit", "warehouseLimit", "storageLimitMb", "ocrPageLimit", "modulesJson", "featuresJson", "trialDays", "isCustom", "isActive", "sortOrder", "versionId", "projectLimit", "supportTier")
VALUES ('plan_starter', 'STARTER', 'Starter', 'For small teams getting started', 2999, 29990, 'INR', 18, 5, 2, 800, 200, ${lit(terms.modulesJson)}, ${lit(terms.modulesJson)}, 14, 0, 1, 0, 'ver_starter_v1', 10, 'Standard')
ON CONFLICT ("planKey") DO NOTHING;`);

  console.log('> seeding public site content');
  await run(fs.readFileSync(path.join(ROOT, 'database/postgres/seed_site_content.sql'), 'utf-8'));

console.log('Platform bootstrap complete.');
console.log(` - Super Admin: ${email}`);
console.log(' - Starter plan published (version ver_starter_v1)');
console.log(' - First platform login will enroll MFA (authenticator app).');
