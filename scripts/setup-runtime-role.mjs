// Creates/updates the least-privilege runtime role via the Supabase Management API.
// Password is generated locally and stored only in the gitignored .env (never printed).
import fs from 'fs';
import crypto from 'crypto';

const ROOT = process.cwd();
const envPath = `${ROOT}/.env`;
const env = {};
for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m || line.trim().startsWith('#')) continue;
  let val = m[2].trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
  env[m[1]] = val;
}
const token = env.SUPABASE_ACCESS_TOKEN;
const ref = new URL(env.SUPABASE_URL).hostname.split('.')[0];
if (!token) throw new Error('SUPABASE_ACCESS_TOKEN missing');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const password = env.RUNTIME_DB_PASSWORD || Array.from(crypto.randomBytes(24)).map((b) => alphabet[b % alphabet.length]).join('');

async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`SQL failed (${res.status}): ${(await res.text()).slice(0, 400)}`);
  return res.json();
}

await sql(`
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'erp_runtime') THEN
    CREATE ROLE erp_runtime LOGIN PASSWORD '${password}';
  ELSE
    ALTER ROLE erp_runtime LOGIN PASSWORD '${password}';
  END IF;
END $$;`);

// Persist password + runtime URL in .env.
let lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
if (!lines.some((l) => /^RUNTIME_DB_PASSWORD=/.test(l))) lines.push(`RUNTIME_DB_PASSWORD=${password}`);
const runtimeUrl = `postgresql://erp_runtime.${ref}:${password}@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`;
lines = lines.map((l) => (/^DATABASE_URL=/.test(l) ? `DATABASE_URL=${runtimeUrl}` : l));
fs.writeFileSync(envPath, lines.join('\n'));

console.log('Runtime role erp_runtime ready. DATABASE_URL now uses it (value hidden in .env).');
