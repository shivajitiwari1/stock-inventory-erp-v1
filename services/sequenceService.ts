import { PoolConnection, RowDataPacket } from 'mysql2/promise';

/**
 * Atomic document number allocation.
 * Must run inside a transaction on a checked-out connection.
 * Numbers are never reused and gaps are allowed by design.
 */
export async function allocateDocumentNumber(
  conn: PoolConnection,
  opts: { companyId: string; docType: string; fiscalYear: string; prefix?: string }
): Promise<string> {
  const { companyId, docType, fiscalYear } = opts;
  const prefix = opts.prefix ?? '';

  // Ensure the counter row exists, then lock it.
  await conn.query(
    `INSERT INTO document_sequences (id, companyId, docType, fiscalYear, prefix, nextNumber, width)
     VALUES (?, ?, ?, ?, ?, 1, 5)
     ON DUPLICATE KEY UPDATE id = id`,
    [`seq_${companyId}_${docType}_${fiscalYear}`, companyId, docType, fiscalYear, prefix]
  );

  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT nextNumber, width, prefix FROM document_sequences
     WHERE companyId = ? AND docType = ? AND fiscalYear = ?
     FOR UPDATE`,
    [companyId, docType, fiscalYear]
  );
  const row = rows[0];
  if (!row) throw new Error('Sequence row missing after upsert');

  const number = `${row.prefix || prefix}${String(row.nextNumber).padStart(Number(row.width), '0')}`;

  await conn.query(
    `UPDATE document_sequences SET nextNumber = nextNumber + 1
     WHERE companyId = ? AND docType = ? AND fiscalYear = ?`,
    [companyId, docType, fiscalYear]
  );

  return number;
}

/** Indian financial year label for a UTC date, e.g. 2026-2027 (April–March). */
export function fiscalYearFor(date: Date = new Date()): string {
  const year = date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  return `${year}-${year + 1}`;
}
