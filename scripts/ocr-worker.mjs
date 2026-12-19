/**
 * Local OCR worker - durable DB-backed queue.
 *
 * Usage:
 *   node scripts/ocr-worker.mjs           # continuous
 *   node scripts/ocr-worker.mjs --once    # process at most one job (tests)
 *
 * Safety properties:
 *  - One worker at a time per database (MySQL named lock).
 *  - Jobs are claimed atomically (PENDING → PROCESSING with lease).
 *  - Processing timeout, limited retries, restart recovery of stale leases.
 *  - Duplicate prevention: one job per document (unique key).
 *  - Concurrency bounded by OCR_WORKER_CONCURRENCY (default 1).
 *  - Never logs document content - only ids, statuses and durations.
 *  - OCR output is a draft for human verification; nothing is posted to stock.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {job as tenantJob} from './tenant-job.mjs';
import { createWorker } from 'tesseract.js';
import sharp from 'sharp';
import { extractFields } from '../lib/ocrExtract.mjs';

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

const host = process.env.DB_HOST ?? '127.0.0.1';
if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error(`Refusing non-local host: ${host}`);
  process.exit(1);
}

const ONCE=true;
const CONCURRENCY=1;
const TIMEOUT_MS=120000;
const LEASE_MINUTES = 10;
const POLL_MS = 3000;
const WORKER_ID = `ocrw_${process.pid}_${Date.now()}`;
let STORAGE_ROOT;
const TESSDATA = path.join(ROOT, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0_best_int');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...args) => console.log(new Date().toISOString(), ...args);

let tesseractWorker = null;
async function getTesseract() {
  if (tesseractWorker) return tesseractWorker;
  tesseractWorker = await createWorker('eng', 1, {
    langPath: TESSDATA,
    cachePath: path.join(ROOT, 'tmp', 'tessdata-cache'),
    gzip: true,
    logger: () => {},
  });
  return tesseractWorker;
}

/** Extract text from a text-layer PDF (scanned PDFs need page rendering - unsupported locally). */
async function pdfText(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false });
  const doc = await task.promise;
  let text = '';
  const maxPages = Math.min(doc.numPages, 50);
  for (let p = 1; p <= maxPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    text += content.items.map((i) => ('str' in i ? i.str : '')).join(' ') + '\n';
  }
  await doc.destroy();
  return { text, pages: doc.numPages };
}

async function processDocument(doc) {
  const absPath = path.join(STORAGE_ROOT, doc.storedPath);
  if (!absPath.startsWith(STORAGE_ROOT + path.sep) || !fs.existsSync(absPath)) {
    throw Object.assign(new Error('Stored file is missing'), { retryable: false });
  }
  const buf = fs.readFileSync(absPath);

  if (doc.mimeType === 'application/pdf') {
    let pdf;
    try {
      pdf = await pdfText(buf);
    } catch (err) {
      throw Object.assign(new Error('Malformed PDF could not be read'), { retryable: false });
    }
    if (pdf.text.replace(/\s+/g, '').length < 20) {
      throw Object.assign(
        new Error('Scanned PDF needs page rendering (not available locally) - upload the pages as images instead'),
        { retryable: false }
      );
    }
    const extraction = extractFields(pdf.text, 90, []);
    return { extraction, pages: pdf.pages, confidence: 90 };
  }

  // Image path: conservative preprocessing (auto-orient, grayscale, normalize).
  const preprocessed = await sharp(buf, { limitInputPixels: 40_000_000 })
    .rotate()
    .grayscale()
    .normalize()
    .toBuffer();

  const worker = await getTesseract();
  const { data } = await worker.recognize(preprocessed);
  const words = Array.isArray(data.words)
    ? data.words.map((w) => ({ text: w.text, confidence: w.confidence }))
    : [];
  const confidence = Math.round(Number(data.confidence ?? 0) * 10) / 10;
  return { extraction: extractFields(data.text ?? '', confidence, words), pages: 1, confidence };
}

async function withTimeout(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(`${label} timed out`), { retryable: true })), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function claimJob(conn) {
  for (let tries = 0; tries < 3; tries++) {
    const [rows] = await conn.query(
      `SELECT j.id AS jobId, j.attempts, j.maxAttempts, d.id, d.companyId, d.storedPath, d.mimeType, d.docType
       FROM ocr_jobs j JOIN ocr_documents d ON d.id = j.documentId
       WHERE j.status = 'PENDING' AND d.status IN ('QUEUED', 'FAILED')
       ORDER BY j.createdAt ASC LIMIT 1`
    );
    if (!rows[0]) return null;
    const job = rows[0];
    const [res] = await conn.query(
      `UPDATE ocr_jobs SET status = 'PROCESSING', lockedAt = NOW(), lockedBy = ?, attempts = attempts + 1, progress = 10
       WHERE id = ? AND status = 'PENDING'`,
      [WORKER_ID, job.jobId]
    );
    if (res.affectedRows === 1) return { ...job, attempts: Number(job.attempts) + 1 };
  }
  return null;
}

async function runJob(conn, job) {
  const started = Date.now();
  await conn.query(`UPDATE ocr_documents SET status = 'PROCESSING' WHERE id = ?`, [job.id]);
  try {
    const { extraction, pages, confidence } = await withTimeout(processDocument(job), TIMEOUT_MS, 'OCR');

    // The document may have been cancelled while processing.
    const [[docRow]] = await conn.query('SELECT status, docType FROM ocr_documents WHERE id = ?', [job.id]);
    if (!docRow || docRow.status === 'CANCELLED') {
      await conn.query(`UPDATE ocr_jobs SET status = 'CANCELLED', lockedAt = NULL, progress = 0 WHERE id = ?`, [job.jobId]);
      log('job cancelled during processing', job.id);
      return;
    }

    await conn.query(
      `UPDATE ocr_documents
       SET status = 'REVIEW_REQUIRED', extractedJson = ?, confidence = ?, pages = ?, docType = COALESCE(docType, ?), errorText = NULL
       WHERE id = ?`,
      [JSON.stringify(extraction), confidence, pages, extraction.docTypeGuess, job.id]
    );
    await conn.query(
      `UPDATE ocr_jobs SET status = 'REVIEW_REQUIRED', lockedAt = NULL, progress = 100 WHERE id = ?`,
      [job.jobId]
    );
    await conn.query(
      `INSERT INTO ocr_usage (id, companyId, usageDate, pages) VALUES (?, ?, CURDATE(), ?)
       ON DUPLICATE KEY UPDATE pages = pages + VALUES(pages)`,
      [`ocruse_${job.companyId}_${new Date().toISOString().slice(0, 10)}`, job.companyId, pages]
    );
    log(`job done ${job.id} pages=${pages} conf=${confidence} in ${Date.now() - started}ms`);
  } catch (err) {
    const retryable = err?.retryable !== false;
    const willRetry = retryable && job.attempts < Number(job.maxAttempts);
    const message = String(err?.message ?? 'OCR failed').slice(0, 500);
    await conn.query(
      `UPDATE ocr_jobs SET status = ?, errorText = ?, lockedAt = NULL, progress = 0 WHERE id = ?`,
      [willRetry ? 'PENDING' : 'FAILED', message, job.jobId]
    );
    await conn.query(
      `UPDATE ocr_documents SET status = ?, errorText = ? WHERE id = ?`,
      [willRetry ? 'QUEUED' : 'FAILED', willRetry ? null : message, job.id]
    );
    log(`job ${willRetry ? 'retry' : 'failed'} ${job.id}: ${message}`);
  }
}

async function main() {
  const {conn,namespace,close}=await tenantJob('ocr');
  STORAGE_ROOT=path.resolve(ROOT,'storage/tenants',namespace);

  const [[lock]] = await conn.query("SELECT GET_LOCK('stock_erp_ocr_worker', 0) AS got");
  if (!lock.got) { log('another OCR worker is already running - exiting'); await close(); return; }

  // Restart recovery: expired leases return to the queue.
  const [recovered] = await conn.query(
    `UPDATE ocr_jobs SET status = 'PENDING', lockedAt = NULL, lockedBy = NULL
     WHERE status = 'PROCESSING' AND (lockedAt IS NULL OR lockedAt < NOW() - INTERVAL ? MINUTE)`,
    [LEASE_MINUTES]
  );
  if (recovered.affectedRows) log(`recovered ${recovered.affectedRows} stale job(s)`);

  log(`OCR worker started (concurrency ${CONCURRENCY}, timeout ${TIMEOUT_MS}ms)`);
  let active = 0;
  try {
    for (;;) {
      if (active >= CONCURRENCY) { await sleep(POLL_MS); continue; }
      const job = await claimJob(conn);
      if (!job) {
        if (ONCE && active === 0) break;
        await sleep(POLL_MS);
        continue;
      }
      active += 1;
      runJob(conn, job).finally(() => { active -= 1; });
      if (ONCE) { await sleep(200); while (active > 0) await sleep(200); break; }
    }
  } finally {
    if (tesseractWorker) await tesseractWorker.terminate().catch(() => {});
    await conn.query("SELECT RELEASE_LOCK('stock_erp_ocr_worker')");
    await close();
    log('OCR worker stopped');
  }
}

main().catch((err) => { console.error('OCR WORKER FAILED:', err.message); process.exit(1); });
