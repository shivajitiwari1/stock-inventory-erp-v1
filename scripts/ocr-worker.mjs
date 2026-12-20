/**
 * Standalone OCR queue runner.
 *
 * Usage:
 *   node scripts/ocr-worker.mjs           # keep polling
 *   node scripts/ocr-worker.mjs --once    # drain once and exit (tests/cron)
 *
 * Requires the Next.js app to be running (APP_URL, default
 * http://127.0.0.1:3000) with the same CRON_SECRET. OCR itself is executed by
 * the shared service behind /api/ocr/process - this script is a thin poller so
 * it can run on localhost, a VPS, or any future worker deployment without
 * duplicating extraction logic.
 *
 * Safety properties:
 *  - Jobs are claimed atomically in the database; concurrent workers are safe.
 *  - Limited retries (maxAttempts, default 3) and stale-lease recovery.
 *  - Never logs document content - only ids, statuses and errors.
 *  - OCR output is a draft for human verification; nothing is posted to stock.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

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

const BASE = (process.env.APP_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const SECRET = process.env.CRON_SECRET;
const ONCE = process.argv.includes('--once');
const POLL_MS = Number(process.env.OCR_WORKER_POLL_MS ?? 5000);

if (!SECRET) {
  console.error('CRON_SECRET is required (must match the Next.js deployment)');
  process.exit(1);
}

async function tick() {
  const res = await fetch(`${BASE}/api/ocr/process`, {
    headers: { Authorization: `Bearer ${SECRET}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  const results = Array.isArray(data.results) ? data.results : [];
  for (const r of results) {
    console.log(new Date().toISOString(), r.status, r.documentId, r.error ?? '');
  }
  return results.length;
}

if (ONCE) {
  const n = await tick();
  console.log(`processed ${n} job(s)`);
} else {
  console.log(`OCR worker polling ${BASE} every ${POLL_MS}ms`);
  for (;;) {
    try { await tick(); } catch (err) { console.error('OCR worker error:', err.message); }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}
