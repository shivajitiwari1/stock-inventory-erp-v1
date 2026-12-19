/**
 * mysql2-compatible type aliases backed by the PostgreSQL driver.
 * Existing call sites import these names, so keeping them avoids touching
 * hundreds of files while the runtime moves to Postgres.
 */
import type { Pool as PgPoolCompat, Connection as PgConnectionCompat, Row } from './sql';

/** A plain result row (mysql2's RowDataPacket). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface RowDataPacket { [column: string]: any }

/** Metadata returned for INSERT/UPDATE/DELETE (mysql2's ResultSetHeader). */
export type ResultSetHeader = {
  affectedRows: number;
  insertId: number;
  changedRows: number;
};

export type FieldPacket = unknown;

export type Pool = PgPoolCompat;
export type PoolConnection = PgConnectionCompat;
export type { Row };
