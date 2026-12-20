/**
 * Generates PostgreSQL DDL + the SQL identifier catalog from the MariaDB schema.
 *
 * Source: scratch MariaDB on 127.0.0.1:3307 (restored from verified dumps).
 * Outputs:
 *   database/postgres/platform.sql   - control/platform schema (applied with search_path=platform)
 *   database/postgres/tenant.sql     - tenant template schema (applied per company schema)
 *   lib/sql/catalog.json             - exact identifier casing for the SQL rewrite layer
 *
 * Structure only - no data is copied.
 */
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';

const HOST = process.env.SRC_DB_HOST || '127.0.0.1';
const PORT = Number(process.env.SRC_DB_PORT || 3307);
const USER = process.env.SRC_DB_USER || 'root';
const PASS = process.env.SRC_DB_PASSWORD || '';
const PLATFORM_DB = 'medhavya_erp_platform';
const TENANT_DBS = [
  'erp_tenant_10fa68e644936b9b', 'erp_tenant_18dc660ccda4845e', 'erp_tenant_1a2b3c4d5e6f7890',
  'erp_tenant_55f3ee99ca7cd8e5', 'erp_tenant_9b9ced8de4964a50', 'erp_tenant_a1b2c3d4e5f67890',
  'erp_tenant_be46a73bbf6000f2', 'erp_tenant_f1e2d3c4b5a69870',
];

const q = (id) => '"' + String(id).replace(/"/g, '""') + '"';

function mapType(col) {
  const dt = String(col.DATA_TYPE).toLowerCase();
  const ct = String(col.COLUMN_TYPE).toLowerCase();
  const len = col.CHARACTER_MAXIMUM_LENGTH;
  const p = col.NUMERIC_PRECISION;
  const s = col.NUMERIC_SCALE;
  switch (dt) {
    case 'tinyint': return 'smallint';
    case 'smallint': return 'smallint';
    case 'mediumint': case 'int': case 'integer': return 'integer';
    case 'bigint': return 'bigint';
    case 'decimal': case 'numeric': return `numeric(${p},${s ?? 0})`;
    case 'float': return 'real';
    case 'double': return 'double precision';
    case 'datetime': case 'timestamp': return 'timestamp(0) without time zone';
    case 'date': return 'date';
    case 'time': return 'time(0) without time zone';
    case 'year': return 'smallint';
    case 'char': return 'extensions.citext';
    case 'varchar': return 'extensions.citext';
    case 'tinytext': case 'text': case 'mediumtext': case 'longtext': return 'extensions.citext';
    case 'json': return 'jsonb';
    case 'enum': return 'extensions.citext';
    case 'set': return 'extensions.citext';
    case 'binary': case 'varbinary': case 'blob': case 'tinyblob': case 'mediumblob': case 'longblob':
      return 'bytea';
    case 'bit': return ct === 'bit(1)' ? 'smallint' : `bit(${p})`;
    default:
      if (dt.includes('unsigned')) return 'numeric';
      throw new Error(`Unmapped type ${ct} on ${col.TABLE_SCHEMA}.${col.TABLE_NAME}.${col.COLUMN_NAME}`);
  }
}

function mapDefault(col) {
  const d = col.COLUMN_DEFAULT;
  const dt = String(col.DATA_TYPE).toLowerCase();
  if (d === null || d === undefined) return null;
  const raw = String(d);
  if (/^current_timestamp(\(\d*\))?$/i.test(raw)) {
    return dt === 'date' ? 'CURRENT_DATE' : "(now() at time zone 'utc')";
  }
  if (raw === 'NULL') return null;
  if (/^b'/i.test(raw)) return Number(raw.slice(2, -1) || 0);
  if (['tinyint', 'smallint', 'mediumint', 'int', 'bigint', 'decimal', 'double', 'float', 'year', 'bit'].includes(dt)) {
    return raw === '' ? '0' : raw;
  }
  if (raw.startsWith('0000-00-00')) return null;
  // MariaDB returns string defaults already quoted: 'India' -> India.
  const inner = raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'") ? raw.slice(1, -1).replace(/''/g, "'") : raw;
  return `'${inner.replace(/'/g, "''")}'`;
}

async function tablesOf(conn, db) {
  const [rows] = await conn.query(
    'SELECT TABLE_NAME t FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=\'BASE TABLE\' ORDER BY TABLE_NAME', [db]);
  return rows.map((r) => r.t);
}

async function describe(conn, db, table) {
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA,
            CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE, ORDINAL_POSITION
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`, [db, table]);
  const [idx] = await conn.query(
    `SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME, INDEX_TYPE
       FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY INDEX_NAME, SEQ_IN_INDEX`, [db, table]);
  const [fks] = await conn.query(
    `SELECT k.CONSTRAINT_NAME, k.COLUMN_NAME, k.REFERENCED_TABLE_SCHEMA, k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME, r.DELETE_RULE, r.UPDATE_RULE
       FROM information_schema.KEY_COLUMN_USAGE k
       JOIN information_schema.REFERENTIAL_CONSTRAINTS r
         ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND r.TABLE_NAME=k.TABLE_NAME
      WHERE k.TABLE_SCHEMA=? AND k.TABLE_NAME=? AND k.REFERENCED_TABLE_NAME IS NOT NULL
      ORDER BY k.CONSTRAINT_NAME, k.ORDINAL_POSITION`, [db, table]);
  const [checks] = await conn.query(
    `SELECT tc.CONSTRAINT_NAME, cc.CHECK_CLAUSE FROM information_schema.TABLE_CONSTRAINTS tc
       JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA=tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME=tc.CONSTRAINT_NAME
      WHERE tc.TABLE_SCHEMA=? AND tc.TABLE_NAME=? AND tc.CONSTRAINT_TYPE='CHECK'`, [db, table]);
  return { cols, idx, fks, checks };
}

function emitTable(db, table, meta, out, fkOut) {
  const colLines = meta.cols.map((c) => {
    let line = `  ${q(c.COLUMN_NAME)} ${mapType(c)}`;
    const def = mapDefault(c);
    if (def !== null) line += ` DEFAULT ${def}`;
    if (c.IS_NULLABLE === 'NO') line += ' NOT NULL';
    const extra = String(c.EXTRA || '').toLowerCase();
    if (extra.includes('auto_increment')) line += ' GENERATED BY DEFAULT AS IDENTITY';
    if (extra.includes('generated') && !extra.includes('auto_increment')) throw new Error(`Generated column unsupported: ${db}.${table}.${c.COLUMN_NAME}`);
    return line;
  });

  const pk = meta.idx.filter((i) => i.INDEX_NAME === 'PRIMARY');
  const uniques = new Map();
  const plain = new Map();
  for (const i of meta.idx) {
    if (i.INDEX_NAME === 'PRIMARY') continue;
    const target = Number(i.NON_UNIQUE) === 0 ? uniques : plain;
    if (!target.has(i.INDEX_NAME)) target.set(i.INDEX_NAME, { cols: [], type: i.INDEX_TYPE });
    target.get(i.INDEX_NAME).cols.push(i.COLUMN_NAME);
  }
  if (pk.length) colLines.push(`  CONSTRAINT ${q('pk_' + table)} PRIMARY KEY (${pk.map((i) => q(i.COLUMN_NAME)).join(', ')})`);
  for (const [name, u] of uniques) colLines.push(`  CONSTRAINT ${q('uq_' + table + '_' + name)} UNIQUE (${u.cols.map(q).join(', ')})`);

  out.push(`CREATE TABLE ${q(table)} (\n${colLines.join(',\n')}\n);`);

  for (const [name, p] of plain) {
    if (p.type === 'FULLTEXT') { out.push(`-- FULLTEXT index ${name} skipped (MySQL-only semantics)`); continue; }
    out.push(`CREATE INDEX ${q('idx_' + table + '_' + name)} ON ${q(table)} (${p.cols.map(q).join(', ')});`);
  }

  const fkGroups = new Map();
  for (const f of meta.fks) {
    if (!fkGroups.has(f.CONSTRAINT_NAME)) fkGroups.set(f.CONSTRAINT_NAME, { cols: [], refTable: f.REFERENCED_TABLE_NAME, refCols: [], del: f.DELETE_RULE, upd: f.UPDATE_RULE });
    const g = fkGroups.get(f.CONSTRAINT_NAME);
    g.cols.push(f.COLUMN_NAME);
    g.refCols.push(f.REFERENCED_COLUMN_NAME);
  }
  for (const [name, g] of fkGroups) {
    fkOut.push(`ALTER TABLE ${q(table)} ADD CONSTRAINT ${q('fk_' + table + '_' + name)} FOREIGN KEY (${g.cols.map(q).join(', ')}) REFERENCES ${q(g.refTable)} (${g.refCols.map(q).join(', ')})${g.del !== 'NO ACTION' ? ' ON DELETE ' + g.del : ''}${g.upd !== 'NO ACTION' ? ' ON UPDATE ' + g.upd : ''};`);
  }

  for (const c of meta.checks) {
    out.push(`-- CHECK ${c.CONSTRAINT_NAME}: ${c.CHECK_CLAUSE}`);
  }

  const onUpdate = meta.cols.filter((c) => String(c.EXTRA || '').toLowerCase().includes('on update'));
  for (const c of onUpdate) {
    const fn = `trg_${table}_${c.COLUMN_NAME}_upd`;
    out.push(`CREATE OR REPLACE FUNCTION ${q(fn)}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.${q(c.COLUMN_NAME)} := (now() at time zone 'utc'); RETURN NEW; END $$;`);
    out.push(`DROP TRIGGER IF EXISTS ${q(fn)} ON ${q(table)};`);
    out.push(`CREATE TRIGGER ${q(fn)} BEFORE UPDATE ON ${q(table)} FOR EACH ROW EXECUTE FUNCTION ${q(fn)}();`);
  }
}

async function main() {
  const conn = await mysql.createConnection({ host: HOST, port: PORT, user: USER, password: PASS });

  // ---------- platform ----------
  const platformTables = await tablesOf(conn, PLATFORM_DB);
  const platformOut = [
    '-- Generated by scripts/generate-pg-schema.mjs from the verified MariaDB schema.',
    '-- Applied with search_path set to the platform schema. Structure only.',
    'CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensions;',
    '',
  ];
  const columnCatalog = new Map();
  const addCols = (cols) => {
    for (const c of cols) {
      const key = c.COLUMN_NAME.toLowerCase();
      if (!columnCatalog.has(key)) columnCatalog.set(key, new Set());
      columnCatalog.get(key).add(c.COLUMN_NAME);
    }
  };
  const platformFks = [];
  for (const t of platformTables) {
    const meta = await describe(conn, PLATFORM_DB, t);
    addCols(meta.cols);
    emitTable(PLATFORM_DB, t, meta, platformOut, platformFks);
    platformOut.push('');
  }
  platformOut.push(...platformFks);

  // ---------- tenant (union across all tenant DBs, drift-checked) ----------
  const tenantDefs = new Map(); // table -> {db, meta}
  const drift = [];
  for (const db of TENANT_DBS) {
    for (const t of await tablesOf(conn, db)) {
      const meta = await describe(conn, db, t);
      addCols(meta.cols);
      const sig = JSON.stringify(meta.cols.map((c) => [c.COLUMN_NAME, c.COLUMN_TYPE, c.IS_NULLABLE, c.COLUMN_DEFAULT, c.EXTRA]))
        + JSON.stringify(meta.idx.map((i) => [i.INDEX_NAME, i.NON_UNIQUE, i.COLUMN_NAME]));
      if (!tenantDefs.has(t)) tenantDefs.set(t, { db, meta, sig });
      else if (tenantDefs.get(t).sig !== sig) drift.push(`${t}: ${tenantDefs.get(t).db} vs ${db}`);
    }
  }
  const tenantOut = [
    '-- Generated by scripts/generate-pg-schema.mjs from the verified MariaDB schema (union of tenants).',
    '-- Applied per company schema with search_path set to that schema. Structure only.',
    'CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensions;',
    '',
  ];
  const tenantFks = [];
  for (const t of [...tenantDefs.keys()].sort()) {
    emitTable('tenant', t, tenantDefs.get(t).meta, tenantOut, tenantFks);
    tenantOut.push('');
  }
  tenantOut.push(...tenantFks);

  fs.mkdirSync('database/postgres', { recursive: true });
  fs.writeFileSync('database/postgres/platform.sql', platformOut.join('\n'));
  fs.writeFileSync('database/postgres/tenant.sql', tenantOut.join('\n'));

  const columns = {};
  const ambiguous = [];
  for (const [key, set] of columnCatalog) {
    if (set.size === 1) columns[key] = [...set][0];
    else ambiguous.push(`${key}: ${[...set].join(' / ')}`);
  }
  fs.mkdirSync('lib/sql', { recursive: true });
  fs.writeFileSync('lib/sql/catalog.json', JSON.stringify({ columns, ambiguous: ambiguous.sort() }, null, 1));

  console.log(`platform tables: ${platformTables.length}`);
  console.log(`tenant tables (union): ${tenantDefs.size}`);
  console.log(`column catalog entries: ${Object.keys(columns).length}, ambiguous: ${ambiguous.length}`);
  if (ambiguous.length) console.log('ambiguous columns (first 20):\n' + ambiguous.slice(0, 20).join('\n'));
  if (drift.length) {
    console.log('TENANT SCHEMA DRIFT (kept first definition):');
    for (const d of drift.slice(0, 40)) console.log(' - ' + d);
  }
  await conn.end();
}

main().catch((e) => { console.error('GENERATION FAILED:', e.message); process.exit(1); });
