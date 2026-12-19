// Inspect the Supabase pooler TLS certificate and test connectivity. No secrets printed.
import fs from 'fs';
import path from 'path';
import tls from 'tls';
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

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
const u = new URL(url);
console.log('Host:', u.hostname, 'Port:', u.port);

await new Promise((resolve) => {
  const socket = tls.connect({ host: u.hostname, port: Number(u.port), servername: u.hostname, rejectUnauthorized: false }, () => {
    const cert = socket.getPeerCertificate();
    console.log('Subject:', cert.subject?.CN);
    console.log('Issuer:', cert.issuer?.O, '/', cert.issuer?.CN);
    console.log('Valid to:', cert.valid_to);
    console.log('Chain length:', socket.getPeerCertificateChain?.()?.length ?? 'n/a');
    socket.end();
    resolve();
  });
  socket.on('error', (e) => { console.error('TLS error:', e.code || e.message); resolve(); });
});

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
try {
  await client.connect();
  const { rows } = await client.query('select current_database() db, current_user usr');
  console.log('Connection OK:', rows[0].db, '/', rows[0].usr);
} catch (e) {
  console.error('Connection failed:', e.code || e.message);
} finally {
  await client.end().catch(() => {});
}
