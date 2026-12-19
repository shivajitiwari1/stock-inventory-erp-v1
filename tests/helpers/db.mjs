import fs from 'fs';
import mysql from 'mysql2/promise';

/** Loads local .env values (never printed). */
export function loadLocalEnv() {
  if (!fs.existsSync('.env')) return;
  for (const line of fs.readFileSync('.env', 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

export function dbConfig() {
  loadLocalEnv();
  return {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'stock_inventory_erp',
  };
}

export async function connect() {
  return mysql.createConnection(dbConfig());
}
