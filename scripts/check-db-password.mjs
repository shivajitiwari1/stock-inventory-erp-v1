// Tests Supabase Postgres connectivity with a candidate password (never printed).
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

const candidate = process.env.CANDIDATE_DB_PASSWORD;
if (!candidate) { console.error('CANDIDATE_DB_PASSWORD missing'); process.exit(1); }

for (const name of ['DATABASE_URL', 'MIGRATION_DATABASE_URL']) {
  const raw = process.env[name];
  if (!raw) { console.log(name, '-> missing'); continue; }
  const u = new URL(raw);
  u.password = candidate;
  const client = new pg.Client({ connectionString: u.toString(), ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
  try {
    await client.connect();
    const r = await client.query('select current_database() db, current_user usr, version() ver');
    console.log(`${name} [${u.hostname}:${u.port}] -> OK (${r.rows[0].db}/${r.rows[0].usr})`);
    console.log('  ', r.rows[0].ver.split(',')[0]);
  } catch (e) {
    console.log(`${name} [${u.hostname}:${u.port}] -> FAILED ${e.code || e.message}`);
  } finally {
    await client.end().catch(() => {});
  }
}
