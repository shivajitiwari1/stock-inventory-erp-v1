/**
 * Backfill master data (categories, UOMs) from values already used by products.
 * Idempotent: existing names/codes are skipped (case-insensitive via DB collation).
 *
 * Usage: node scripts/backfill-masters.mjs
 */
import fs from 'fs';
import crypto from 'crypto';
import mysql from 'mysql2/promise';

function loadEnv() {
  if (!fs.existsSync('.env')) return;
  for (const line of fs.readFileSync('.env', 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
loadEnv();

const conn = await mysql.createConnection({
  host: '127.0.0.1', user: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? '', database: process.env.DB_NAME ?? 'stock_inventory_erp',
});

const stableId = (prefix, companyId, value) =>
  `${prefix}_${crypto.createHash('md5').update(`${companyId}:${value}`).digest('hex').slice(0, 16)}`;

try {
  const [categories] = await conn.query(
    `SELECT DISTINCT companyId, TRIM(category) AS name FROM products
     WHERE category IS NOT NULL AND TRIM(category) <> ''`
  );
  for (const row of categories) {
    await conn.query(
      `INSERT IGNORE INTO categories (id, companyId, name, parentId, status) VALUES (?, ?, ?, NULL, 'ACTIVE')`,
      [stableId('cat', row.companyId, row.name.toLowerCase()), row.companyId, row.name]
    );
  }

  const [units] = await conn.query(
    `SELECT DISTINCT companyId, UPPER(TRIM(unitType)) AS code FROM products
     WHERE unitType IS NOT NULL AND TRIM(unitType) <> ''`
  );
  for (const row of units) {
    await conn.query(
      `INSERT IGNORE INTO uoms (id, companyId, code, name, baseUomId, conversion, status) VALUES (?, ?, ?, ?, NULL, NULL, 'ACTIVE')`,
      [stableId('uom', row.companyId, row.code), row.companyId, row.code, row.code]
    );
  }

  const [[counts]] = await conn.query(
    `SELECT (SELECT COUNT(*) FROM categories) AS categories, (SELECT COUNT(*) FROM uoms) AS uoms`
  );
  console.log(`Backfill complete: ${counts.categories} categories, ${counts.uoms} units (from product data, no duplicates).`);
} finally {
  await conn.end();
}
