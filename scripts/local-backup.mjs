/**
 * Local backup: database dump + private storage files + manifest with checksums.
 *
 * Usage: node scripts/local-backup.mjs [--label manual]
 * Output: backups/<timestamp>-<label>/db.sql, files/, manifest.json
 * Retention: keeps the newest 10 verified backups (configurable via BACKUP_KEEP).
 * The most recent backup is never deleted.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

function loadEnv() {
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
}
loadEnv();

const args = process.argv.slice(2);
const labelIndex = args.indexOf('--label');
const label = labelIndex >= 0 ? args[labelIndex + 1] : 'manual';

const host = process.env.DB_HOST ?? '127.0.0.1';
if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error(`Refusing non-local host: ${host}`);
  process.exit(1);
}

const DB = process.env.DB_NAME ?? 'stock_inventory_erp';
const BACKUP_ROOT = path.resolve(ROOT, process.env.BACKUP_PATH ?? './backups');
const STORAGE_ROOT = path.resolve(ROOT, process.env.STORAGE_PATH ?? './storage');
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP ?? 10));
const MYSQLDUMP = process.env.MYSQLDUMP_PATH ?? 'C:/xampp/mysql/bin/mysqldump.exe';

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const backupDir = path.join(BACKUP_ROOT, `${timestamp}-${label}`);

fs.mkdirSync(backupDir, { recursive: true });

async function dumpDatabaseToFile() {
  const dumpPath = path.join(backupDir, 'db.sql');
  const out = execFileSync(
    MYSQLDUMP,
    [
      `--host=${host}`,
      `--port=${process.env.DB_PORT ?? 3306}`,
      `--user=${process.env.DB_BACKUP_USER ?? process.env.DB_USER ?? 'root'}`,
      '--single-transaction', '--skip-lock-tables', '--no-tablespaces',
      '--routines', '--triggers', '--events',
      DB,
    ],
    {
      env: { ...process.env, MYSQL_PWD: process.env.DB_BACKUP_PASSWORD ?? process.env.DB_PASSWORD ?? '' },
      maxBuffer: 512 * 1024 * 1024,
    }
  );
  fs.writeFileSync(dumpPath, out, { mode: 0o600 });
  return dumpPath;
}

function copyStorage() {
  const dest = path.join(backupDir, 'files');
  const entries = [];
  if (!fs.existsSync(STORAGE_ROOT)) return entries;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const src = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(src); continue; }
      const rel = path.relative(STORAGE_ROOT, src);
      const target = path.join(dest, rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(src, target);
      const content = fs.readFileSync(src);
      entries.push({ path: rel.replace(/\\/g, '/'), bytes: content.length, sha256: sha256(content) });
    }
  };
  walk(STORAGE_ROOT);
  return entries;
}

async function main() {
  console.log(`Backup target: ${path.relative(ROOT, backupDir)}`);

  const dumpPath = await dumpDatabaseToFile();
  const dumpBuf = fs.readFileSync(dumpPath);

  const files = copyStorage();

  const conn = await mysql.createConnection({
    host,
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_BACKUP_USER ?? process.env.DB_USER ?? 'root',
    password: process.env.DB_BACKUP_PASSWORD ?? process.env.DB_PASSWORD ?? '',
    database: DB,
  });
  const [tables] = await conn.query("SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'", [DB]);
  const counts = {};
  for (const table of ['dmr_import_rows', 'users', 'companies', 'stock_ledger', 'audit_logs']) {
    const [[row]] = await conn.query(`SELECT COUNT(*) AS c FROM \`${table}\``);
    counts[table] = Number(row.c);
  }
  await conn.end();

  const manifest = {
    createdAt: new Date().toISOString(),
    appVersion: '0.1.0',
    database: DB,
    engine: 'MariaDB 10.4.32',
    label,
    dump: { file: 'db.sql', bytes: dumpBuf.length, sha256: sha256(dumpBuf) },
    tableCount: Number(tables[0].c),
    rowCounts: counts,
    files,
  };
  fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // Retention: keep newest KEEP backups, never delete the newest one.
  const all = fs.readdirSync(BACKUP_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(BACKUP_ROOT, d.name, 'manifest.json')))
    .map((d) => d.name)
    .sort()
    .reverse();
  for (const old of all.slice(KEEP)) {
    fs.rmSync(path.join(BACKUP_ROOT, old), { recursive: true, force: true });
    console.log(`Retention: removed old backup ${old}`);
  }

  console.log(`Backup complete: db.sql ${(dumpBuf.length / 1024 / 1024).toFixed(2)} MB sha256=${manifest.dump.sha256.slice(0, 16)}…`);
  console.log(`Tables: ${manifest.tableCount} | DMR rows: ${counts.dmr_import_rows} | Users: ${counts.users} | Storage files: ${files.length}`);
}

main().catch((err) => {
  console.error('BACKUP FAILED:', err.message);
  process.exit(1);
});
