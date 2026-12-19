import { context } from './controlDb';
import type { Pool,PoolConnection,ResultSetHeader } from '@/lib/sql-types';
export function getPool():Pool {return context().db}

/** Run a query and return rows (SELECT) or the raw result. */
// Default `any` keeps backwards compatibility with existing call sites;
// new code should pass an explicit row type.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function d1Query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await getPool().query(sql, params);
  return rows as unknown as T[];
}

/** Run a statement and return affected-row metadata. */
export async function d1Run(
  sql: string,
  params: unknown[] = []
): Promise<{ changes: number; last_row_id: number }> {
  const [result] = await getPool().query<ResultSetHeader>(sql, params);
  return { changes: result.affectedRows ?? 0, last_row_id: result.insertId ?? 0 };
}

/** Run several statements sequentially inside one transaction. */
export async function d1Batch(statements: Array<{ sql: string; params?: unknown[] }>): Promise<void> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    for (const stmt of statements) {
      await conn.query(stmt.sql, stmt.params ?? []);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Execute `fn` inside a single transaction on one checked-out connection.
 * Rolls back on any error. Bounded retry for deadlock/lock-wait errors.
 */
export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>,
  opts: { maxAttempts?: number } = {}
): Promise<T> {
  const maxAttempts = opts.maxAttempts ?? 3;
  for (let attempt = 1; ; attempt++) {
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      try { await conn.rollback(); } catch { /* connection already broken */ }
      const code = (err as { code?: string } | null)?.code;
      // MySQL-era codes kept for compatibility; 40P01/40001 are Postgres deadlock/serialization.
      const retryable = code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT' || code === '40P01' || code === '40001';
      if (!retryable || attempt >= maxAttempts) throw err;
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 50 * attempt) + 20 * attempt));
    } finally {
      conn.release();
    }
  }
}
