// Try every configured Postgres endpoint with the configured password. No secrets printed.
import fs from 'fs';
import path from 'path';
import pg from 'pg';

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

const ref = new URL(process.env.SUPABASE_URL).hostname.split('.')[0];
const candidates = [];
for (const name of ['DATABASE_URL', 'MIGRATION_DATABASE_URL']) {
  if (process.env[name]) candidates.push({ label: name, url: process.env[name] });
}
const base = new URL(process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL);
const direct = new URL(base);
direct.hostname = `db.${ref}.supabase.co`;
direct.port = '5432';
candidates.push({ label: 'direct-host (same password)', url: direct.toString() });

for (const { label, url } of candidates) {
  const u = new URL(url);
  const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 });
  try {
    await client.connect();
    const r = await client.query('select current_database() db, current_user usr');
    console.log(`${label} [${u.hostname}:${u.port}] -> OK (${r.rows[0].db}/${r.rows[0].usr})`);
  } catch (e) {
    console.log(`${label} [${u.hostname}:${u.port}] -> FAILED ${e.code || e.message}`);
  } finally {
    await client.end().catch(() => {});
  }
}
