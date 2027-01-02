/**
 * Fails fast unless the test environment is explicitly isolated.
 * Usage: node scripts/verify-test-db-isolation.mjs
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
function loadEnv(file) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
for (const f of ['.env.test.local', '.env.test', '.env.local', '.env']) loadEnv(f);

const dbUrl = process.env.DATABASE_URL || '';
const dbName = process.env.DB_NAME || '';
const erpQa = process.env.ERP_QA || '';
const allow = process.env.ALLOW_TEST_DB === '1';

const problems = [];
if (!allow) problems.push('ALLOW_TEST_DB=1 is required to run write-based tests.');
if (erpQa !== '1') problems.push('ERP_QA=1 is required (selects QA control DB name).');
if (dbName && !/test/i.test(dbName)) problems.push(`DB_NAME does not look like a test DB: ${dbName}`);
if (dbUrl) {
  const lower = dbUrl.toLowerCase();
  if (!/(test|localhost|127\.0\.0\.1)/.test(lower)) problems.push('DATABASE_URL does not look like a local/test database (contains no test/localhost marker).');
  if (lower.includes('supabase.com') && !/test/i.test(lower)) problems.push('DATABASE_URL points to Supabase and is not explicitly marked test; refusing to prevent business-data risk.');
}

if (problems.length) {
  console.error('TEST DB ISOLATION CHECK FAILED:');
  for (const p of problems) console.error('- ' + p);
  process.exit(1);
}
console.log('TEST DB ISOLATION CHECK PASSED (guardrails only; verify target DB is disposable).');
