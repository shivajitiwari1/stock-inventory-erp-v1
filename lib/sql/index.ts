/**
 * PostgreSQL driver with a mysql2-compatible surface.
 *
 * The application was written against mysql2 (`pool.query` returning
 * `[rows, fields]`, `conn.beginTransaction()`, ...). This module keeps that
 * contract on top of `pg` so every existing call site works unchanged, while
 * SQL is translated by ./rewrite.
 */
import pg from 'pg';
import { rewrite, type SqlParam } from './rewrite';

// Match mysql2's default value decoding.
pg.types.setTypeParser(20, (v) => Number(v)); // int8 -> number
pg.types.setTypeParser(1114, (v) => v); // timestamp -> string
pg.types.setTypeParser(1082, (v) => v); // date -> string
pg.types.setTypeParser(1083, (v) => v); // time -> string
pg.types.setTypeParser(1184, (v) => v); // timestamptz -> string
pg.types.setTypeParser(1700, (v) => v); // numeric -> string
pg.types.setTypeParser(114, (v) => v); // json -> string
pg.types.setTypeParser(3802, (v) => v); // jsonb -> string

export type ResultHeader = { affectedRows: number; insertId: number; changedRows: number };
/** mysql2 convention: T is the rows type (e.g. RowDataPacket[]) or ResultSetHeader. */
export type QueryResult<T> = [T, unknown[]];
/** A plain result row (mysql2-compatible). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = { [column: string]: any };

function normalizeParam(value: SqlParam): SqlParam {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${value.getUTCFullYear()}-${p(value.getUTCMonth() + 1)}-${p(value.getUTCDate())} ${p(value.getUTCHours())}:${p(value.getUTCMinutes())}:${p(value.getUTCSeconds())}`;
  }
  return value;
}

type Executor = { query: (cfg: { text: string; values: unknown[] }) => Promise<pg.QueryResult> };

async function run(executor: Executor, sql: string, params: SqlParam[], schema: string): Promise<QueryResult<unknown>> {
  const { text, values } = rewrite(sql, params, schema);
  const res = await executor.query({ text, values: values.map(normalizeParam) });
  if (res.command === 'SELECT' || res.command === 'SHOW' || res.fields.length > 0) {
    return [res.rows, res.fields];
  }
  const header: ResultHeader = { affectedRows: res.rowCount ?? 0, insertId: 0, changedRows: res.rowCount ?? 0 };
  return [header, []];
}

export class Connection {
  constructor(private client: pg.PoolClient, private schema: string) {}
  /** A view of the same connection bound to another schema (stays in the same transaction). */
  withSchema(schema: string): Connection {
    return new Connection(this.client, schema);
  }
  query<T = Row>(sql: string, params: SqlParam[] = []): Promise<QueryResult<T>> {
    return run(this.client, sql, params, this.schema) as Promise<QueryResult<T>>;
  }
  async beginTransaction(): Promise<void> { await this.client.query('BEGIN'); }
  async commit(): Promise<void> { await this.client.query('COMMIT'); }
  async rollback(): Promise<void> { await this.client.query('ROLLBACK'); }
  release(): void { this.client.release(); }
}

export class Pool {
  constructor(private pool: pg.Pool, public schema: string) {}
  /** A view of the same underlying pool bound to another schema. */
  withSchema(schema: string): Pool {
    return new Pool(this.pool, schema);
  }
  query<T = Row>(sql: string, params: SqlParam[] = []): Promise<QueryResult<T>> {
    return run(this.pool, sql, params, this.schema) as Promise<QueryResult<T>>;
  }
  async getConnection(): Promise<Connection> {
    return new Connection(await this.pool.connect(), this.schema);
  }
  end(): Promise<void> { return this.pool.end(); }
}

export type PoolConfig = {
  connectionString: string;
  schema: string;
  max?: number;
  ssl?: boolean | { rejectUnauthorized: boolean };
};

export function createPool(cfg: PoolConfig): Pool {
  const pool = new pg.Pool({
    connectionString: cfg.connectionString,
    max: cfg.max ?? 3,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    query_timeout: 30_000,
    ssl: cfg.ssl ?? { rejectUnauthorized: true },
    application_name: 'medhavya-erp',
  });
  pool.on('error', (e) => console.error('PG pool error', (e as { code?: string }).code ?? 'unexpected'));
  return new Pool(pool, cfg.schema);
}

export { rewrite } from './rewrite';
export type { SqlParam } from './rewrite';
