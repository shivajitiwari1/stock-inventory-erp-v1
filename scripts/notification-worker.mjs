/**
 * Local notification worker (no external cron/email).
 *
 * Scans for low/out-of-stock items, overdue POs and stale pending approvals,
 * then creates idempotent in-app notifications:
 *   - deterministic id from the alert key -> INSERT IGNORE, so re-runs never
 *     duplicate an alert for the same day;
 *   - single-execution via a MySQL named lock (safe if scheduled twice);
 *   - per-company scoping.
 *
 * Schedule with Windows Task Scheduler (local only):
 *   schtasks /Create /TN "StockERP Notifications" /SC MINUTE /MO 15 /TR "cmd /c cd /d E:\path\to\stock-inventory-erp && node scripts\notification-worker.mjs"
 *
 * Usage: node scripts/notification-worker.mjs [--dry-run]
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {job} from './tenant-job.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DRY_RUN = process.argv.includes('--dry-run');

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

const {conn,close}=await job('notifications');

const today = new Date().toISOString().slice(0, 10);
let created = 0;

try {
  const [[lock]] = await conn.query("SELECT GET_LOCK('erp_notification_worker', 0) AS got");
  if (!lock.got) {
    console.log('Another worker run is in progress - exiting.');
    process.exit(0);
  }

  const notify = async (companyId, key, type, title, message) => {
    const id = 'ntf_' + crypto.createHash('sha1').update(key).digest('hex').slice(0, 20);
    if (DRY_RUN) { created++; return; }
    const [res] = await conn.query(
      `INSERT IGNORE INTO notifications (id, companyId, type, title, message, dismissedBy, createdAt)
       VALUES (?, ?, ?, ?, ?, '[]', NOW())`,
      [id, companyId, type, title, message]
    );
    created += res.affectedRows;
  };

  // 1. Low / out of stock
  const [lowStock] = await conn.query(
    `SELECT i.companyId, i.productId, i.warehouseId, i.availableQuantity, p.name, p.minQuantity, w.name AS warehouseName
     FROM inventory i
     JOIN products p ON p.id = i.productId
     JOIN warehouses w ON w.id = i.warehouseId
     WHERE i.availableQuantity <= p.minQuantity AND p.minQuantity > 0`
  );
  for (const row of lowStock) {
    await notify(
      row.companyId,
      `low:${row.productId}:${row.warehouseId}:${today}`,
      'LOW_STOCK',
      row.availableQuantity === 0 ? 'Out of stock' : 'Low stock',
      `${row.name} - ${row.availableQuantity} available at ${row.warehouseName} (min ${row.minQuantity})`
    );
  }

  // 2. Overdue purchase orders
  const [overduePo] = await conn.query(
    `SELECT id, companyId, docNo, expectedDate FROM purchase_orders
     WHERE expectedDate IS NOT NULL AND expectedDate < CURDATE()
       AND status IN ('ISSUED', 'PARTIAL_RECEIVED')`
  );
  for (const po of overduePo) {
    await notify(po.companyId, `po-overdue:${po.id}:${today}`, 'PO_OVERDUE',
      'Purchase order overdue', `${po.docNo} expected ${String(po.expectedDate).slice(0, 10)}`);
  }

  // 3. Pending approvals older than one day
  const [staleApprovals] = await conn.query(
    `SELECT id, companyId, docType, docId FROM approval_requests
     WHERE status = 'PENDING' AND createdAt < (NOW() - INTERVAL 1 DAY)`
  );
  for (const a of staleApprovals) {
    await notify(a.companyId, `approval-stale:${a.id}:${today}`, 'APPROVAL_PENDING',
      'Approval pending', `${a.docType} approval waiting for more than a day`);
  }

  console.log(`Notification worker run complete: ${created} new notification(s)${DRY_RUN ? ' (dry run)' : ''}.`);
} finally {
  try { await conn.query("SELECT RELEASE_LOCK('erp_notification_worker')"); } catch { /* ignore */ }
  await close();
}
