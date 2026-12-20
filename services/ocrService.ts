/**
 * OCR queue processor - shared by the Next.js endpoints and the standalone
 * worker. Runs against one tenant schema at a time; every query is scoped by
 * companyId and the caller decides which tenant pool is passed in.
 *
 * Lifecycle: PENDING -> PROCESSING -> REVIEW_REQUIRED (or FAILED). A failed
 * job is retried up to maxAttempts (default 3), then permanently FAILED until
 * a human requeues it. Claims are atomic UPDATE ... WHERE status='PENDING'
 * so two workers can never process the same job.
 */
import type { Pool, RowDataPacket, ResultSetHeader } from '@/lib/sql-types';
import { downloadObject, ownsKey } from '@/lib/storage';
import { ocrBuffer } from '@/lib/ocrEngine.mjs';

// Kept below the Vercel function limit (maxDuration 60s) so a slow job fails
// cleanly and is retried instead of being killed mid-flight.
export const OCR_JOB_TIMEOUT_MS = Number(process.env.OCR_JOB_TIMEOUT_MS ?? 45_000);
export const OCR_TIME_BUDGET_MS = Number(process.env.OCR_TIME_BUDGET_MS ?? 50_000);
export const OCR_MAX_JOBS_PER_RUN = Number(process.env.OCR_MAX_JOBS_PER_RUN ?? 3);
export const OCR_LEASE_MINUTES = Number(process.env.OCR_LEASE_MINUTES ?? 15);

export type OcrProcessStatus = 'REVIEW_REQUIRED' | 'FAILED' | 'RETRY_QUEUED' | 'CANCELLED' | 'SKIPPED';

export interface OcrProcessResult {
  jobId: string;
  documentId: string;
  status: OcrProcessStatus;
  attempts?: number;
  pages?: number;
  confidence?: number;
  error?: string;
  ms?: number;
}

const WORKER_ID = `ocrw_${process.pid}_${Date.now()}`;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(
        () => reject(Object.assign(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`), { retryable: true })),
        ms
      );
    }),
  ]).finally(() => { if (timer) clearTimeout(timer); });
}

/** Returns jobs whose PROCESSING lease expired (crashed/timeout) to the queue. */
export async function recoverStaleOcrJobs(db: Pool, leaseMinutes = OCR_LEASE_MINUTES): Promise<number> {
  const lease = Math.max(1, Math.min(120, Math.floor(leaseMinutes)));
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE ocr_jobs SET status = 'PENDING', lockedAt = NULL, lockedBy = NULL, updatedAt = utc_timestamp()
     WHERE status = 'PROCESSING' AND (lockedAt IS NULL OR lockedAt < utc_timestamp() - interval ${lease} minute)`
  );
  return Number(res.affectedRows ?? 0);
}

interface ClaimedJob extends RowDataPacket {
  jobId: string;
  attempts: number;
  maxAttempts: number;
  documentId: string;
  docCompanyId: string;
  storedPath: string;
  mimeType: string;
}

async function claimJob(db: Pool, companyId: string, documentId?: string): Promise<ClaimedJob | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT j.id AS jobId, j.attempts, j.maxAttempts,
            d.id AS documentId, d.companyId AS docCompanyId, d.storedPath, d.mimeType
     FROM ocr_jobs j JOIN ocr_documents d ON d.id = j.documentId
     WHERE j.companyId = ? AND j.status = 'PENDING' AND d.status IN ('QUEUED', 'FAILED')
       ${documentId ? 'AND j.documentId = ?' : ''}
     ORDER BY j.createdAt ASC LIMIT 5`,
    documentId ? [companyId, documentId] : [companyId]
  );
  for (const row of rows) {
    // Atomic claim: only one caller can flip PENDING -> PROCESSING.
    const [res] = await db.query<ResultSetHeader>(
      `UPDATE ocr_jobs
       SET status = 'PROCESSING', lockedAt = utc_timestamp(), lockedBy = ?,
           attempts = attempts + 1, progress = 10, updatedAt = utc_timestamp()
       WHERE id = ? AND companyId = ? AND status = 'PENDING' AND attempts < maxAttempts`,
      [WORKER_ID, row.jobId, companyId]
    );
    if (Number(res.affectedRows ?? 0) === 1) {
      return { ...(row as ClaimedJob), attempts: Number(row.attempts) + 1 };
    }
  }
  return null;
}

/** Adds consumed pages to the daily usage row (portable upsert). */
async function addUsage(db: Pool, companyId: string, pages: number): Promise<void> {
  if (!Number.isFinite(pages) || pages <= 0) return;
  const [res] = await db.query<ResultSetHeader>(
    'UPDATE ocr_usage SET pages = pages + ? WHERE companyId = ? AND usageDate = curdate()',
    [pages, companyId]
  );
  if (Number(res.affectedRows ?? 0) > 0) return;
  try {
    await db.query(
      'INSERT INTO ocr_usage (id, companyId, usageDate, pages) VALUES (?, ?, curdate(), ?)',
      [`ocruse_${companyId}_${new Date().toISOString().slice(0, 10)}`, companyId, pages]
    );
  } catch {
    // Concurrent insert won the race - add to the existing row instead.
    await db.query('UPDATE ocr_usage SET pages = pages + ? WHERE companyId = ? AND usageDate = curdate()', [pages, companyId]);
  }
}

async function processOne(db: Pool, job: ClaimedJob): Promise<OcrProcessResult> {
  const started = Date.now();
  const companyId = String(job.docCompanyId);
  const base = { jobId: String(job.jobId), documentId: String(job.documentId), attempts: Number(job.attempts) };
  try {
    const [docs] = await db.query<RowDataPacket[]>(
      'SELECT id, companyId, storedPath, mimeType, status FROM ocr_documents WHERE id = ? AND companyId = ?',
      [job.documentId, companyId]
    );
    const doc = docs[0];
    if (!doc) throw Object.assign(new Error('Document not found'), { retryable: false });
    if (!ownsKey(companyId, String(doc.storedPath))) {
      throw Object.assign(new Error('Stored document path is outside the company scope'), { retryable: false });
    }

    await db.query("UPDATE ocr_documents SET status = 'PROCESSING', errorText = NULL, updatedAt = utc_timestamp() WHERE id = ? AND companyId = ?", [job.documentId, companyId]);

    const { data } = await downloadObject(String(doc.storedPath));
    const result = await withTimeout(ocrBuffer(data, String(doc.mimeType)), OCR_JOB_TIMEOUT_MS, 'OCR');

    // The user may have cancelled while OCR was running.
    const [cur] = await db.query<RowDataPacket[]>('SELECT status FROM ocr_documents WHERE id = ?', [job.documentId]);
    if (!cur[0] || cur[0].status === 'CANCELLED') {
      await db.query("UPDATE ocr_jobs SET status = 'CANCELLED', lockedAt = NULL, lockedBy = NULL, progress = 0 WHERE id = ?", [job.jobId]);
      return { ...base, status: 'CANCELLED', ms: Date.now() - started };
    }

    await db.query(
      `UPDATE ocr_documents
       SET status = 'REVIEW_REQUIRED', extractedJson = ?, confidence = ?, pages = ?,
           docType = coalesce(docType, ?), errorText = NULL, updatedAt = utc_timestamp()
       WHERE id = ? AND companyId = ?`,
      [JSON.stringify(result.extraction), result.confidence, result.pages, result.extraction?.docTypeGuess ?? null, job.documentId, companyId]
    );
    await db.query(
      `UPDATE ocr_jobs SET status = 'REVIEW_REQUIRED', progress = 100, lockedAt = NULL, lockedBy = NULL, errorText = NULL, updatedAt = utc_timestamp()
       WHERE id = ?`,
      [job.jobId]
    );
    await addUsage(db, companyId, result.pages);
    return { ...base, status: 'REVIEW_REQUIRED', pages: result.pages, confidence: result.confidence, ms: Date.now() - started };
  } catch (err) {
    const message = String((err as Error)?.message ?? 'OCR failed').slice(0, 500);
    const retryable = (err as { retryable?: boolean })?.retryable !== false;
    const willRetry = retryable && Number(job.attempts) < Number(job.maxAttempts);

    await db.query(
      `UPDATE ocr_jobs SET status = ?, errorText = ?, lockedAt = NULL, lockedBy = NULL, progress = 0, updatedAt = utc_timestamp()
       WHERE id = ?`,
      [willRetry ? 'PENDING' : 'FAILED', message, job.jobId]
    );
    await db.query(
      'UPDATE ocr_documents SET status = ?, errorText = ?, updatedAt = utc_timestamp() WHERE id = ? AND companyId = ?',
      [willRetry ? 'QUEUED' : 'FAILED', willRetry ? null : message, job.documentId, companyId]
    );
    return { ...base, status: willRetry ? 'RETRY_QUEUED' : 'FAILED', error: message, ms: Date.now() - started };
  }
}

/**
 * Processes pending OCR jobs for one company. Stops at maxJobs or when the
 * time budget is exhausted (so a serverless invocation can finish cleanly).
 */
export async function processOcrQueue(
  db: Pool,
  options: { companyId: string; documentId?: string; maxJobs?: number; timeBudgetMs?: number }
): Promise<OcrProcessResult[]> {
  const maxJobs = Math.max(1, Math.min(10, options.maxJobs ?? OCR_MAX_JOBS_PER_RUN));
  const budget = Math.max(5_000, options.timeBudgetMs ?? OCR_TIME_BUDGET_MS);
  const started = Date.now();
  const results: OcrProcessResult[] = [];

  await recoverStaleOcrJobs(db).catch(() => 0);

  for (let i = 0; i < maxJobs; i++) {
    if (Date.now() - started > budget) break;
    const job = await claimJob(db, options.companyId, options.documentId);
    if (!job) break;
    results.push(await processOne(db, job));
  }
  return results;
}
