/**
 * Bootstraps the minimum platform data on an empty Supabase database:
 *  - the Super Admin principal (from ADMIN_BOOTSTRAP_EMAIL/PASSWORD)
 *  - core policies
 *  - one published starter plan (needed for company registration)
 *
 * Idempotent. Uses MIGRATION_DATABASE_URL; run once after apply-supabase-schema.
 * Usage: node scripts/bootstrap-platform.mjs
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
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

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) { console.error('MIGRATION_DATABASE_URL missing'); process.exit(1); }
const email = (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD || '';
if (!email || password.length < 12) {
  console.error('ADMIN_BOOTSTRAP_EMAIL and a strong ADMIN_BOOTSTRAP_PASSWORD (12+ chars) are required');
  process.exit(1);
}

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const passwordHash = await bcrypt.hash(password, 12);
  await client.query('BEGIN');
  await client.query('SET LOCAL search_path TO platform');

  await client.query(
    `INSERT INTO principals (id, name, email, password, active, version)
     VALUES ($1, $2, $3, $4, 1, 1)
     ON CONFLICT (email) DO NOTHING`,
    ['prn_owner', 'Platform Owner', email, passwordHash]
  );

  for (const [name, value] of [['registration', 'open'], ['backupInterval', '1']]) {
    await client.query('INSERT INTO policies (name, value) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', [name, value]);
  }

  const modules = ['dashboard', 'masters', 'users', 'backup', 'support', 'approvals', 'warehouses', 'inventory'];
  const terms = {
    name: 'Starter', planKey: 'STARTER', currency: 'INR', monthlyPrice: '2999.00', annualPrice: '29990.00',
    gstPercent: '18', trialDays: 14, modulesJson: JSON.stringify(modules), featuresJson: JSON.stringify(modules),
    userLimit: 5, warehouseLimit: 2, projectLimit: 10, storageLimitMb: 800, ocrPageLimit: 200, supportTier: 'Standard',
  };
  const versionId = 'ver_starter_v1';
  await client.query(
    `INSERT INTO versions (id, planKey, terms, state, created) VALUES ($1, 'STARTER', $2, 'PUBLISHED', now() at time zone 'utc')
     ON CONFLICT (id) DO NOTHING`,
    [versionId, JSON.stringify(terms)]
  );
  await client.query(
    `INSERT INTO site_plans (id, planKey, name, tagline, "monthlyPrice", "annualPrice", currency, "gstPercent",
       "userLimit", "warehouseLimit", "storageLimitMb", "ocrPageLimit", "modulesJson", "featuresJson", "trialDays",
       "isCustom", "isActive", "sortOrder", "versionId", "projectLimit", "supportTier")
     VALUES ($1,'STARTER','Starter','For small teams getting started',$2,$3,'INR',18,5,2,800,200,$4,$4,14,0,1,0,$5,10,'Standard')
     ON CONFLICT ("planKey") DO NOTHING`,
    ['plan_starter', terms.monthlyPrice, terms.annualPrice, terms.modulesJson, versionId]
  );

  await client.query('COMMIT');
  console.log('Platform bootstrap complete.');
  console.log(` - Super Admin: ${email}`);
  console.log(` - Starter plan published (version ${versionId})`);
  console.log(' - First platform login will enroll MFA (authenticator app).');
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('BOOTSTRAP FAILED:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
void crypto;
