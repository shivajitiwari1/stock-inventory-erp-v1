// Verifies .env integrity and tests the pooler with explicit connection fields.
import fs from 'fs';
import path from 'path';
import pg from 'pg';

const ROOT = process.cwd();
const env = {};
for (const file of ['.env.local', '.env']) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (env[m[1]] === undefined) env[m[1]] = val;
  }
}

const u = new URL(env.DATABASE_URL);
const candidate = process.env.CANDIDATE_DB_PASSWORD ?? '';
console.log('host matches:', u.hostname === 'aws-0-eu-central-1.pooler.supabase.com', ' port:', u.port === '6543');
console.log('user matches:', decodeURIComponent(u.username) === 'postgres.istsylxeyaslswkfbbwp');
console.log('database matches:', u.pathname === '/postgres');
console.log('password in .env equals candidate:', decodeURIComponent(u.password) === candidate);
console.log('password length:', decodeURIComponent(u.password).length);

for (const port of [6543, 5432]) {
  const client = new pg.Client({
    host: 'aws-0-eu-central-1.pooler.supabase.com',
    port,
    database: 'postgres',
    user: 'postgres.istsylxeyaslswkfbbwp',
    password: decodeURIComponent(u.password),
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });
  try {
    await client.connect();
    const r = await client.query('select current_database() db, current_user usr');
    console.log(`explicit fields port ${port} -> OK (${r.rows[0].db}/${r.rows[0].usr})`);
  } catch (e) {
    console.log(`explicit fields port ${port} -> FAILED ${e.code || e.message}`);
  } finally {
    await client.end().catch(() => {});
  }
}
