import {tenantHandler} from '@/lib/tenantHandler';
import {storageRootPath} from '@/lib/controlDb';
import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

/**
 * Detailed local system health. Requires settings:view (admin-level).
 * Never returns secrets, connection strings or absolute paths.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'view');

    const checks: { name: string; ok: boolean; detail?: string }[] = [];

    try {
      await d1Query('SELECT 1');
      checks.push({ name: 'database', ok: true });
    } catch {
      checks.push({ name: 'database', ok: false, detail: 'connection failed' });
    }

    const storageRoot = storageRootPath();
    const storageOk = fs.existsSync(storageRoot);
    checks.push({ name: 'storage', ok: storageOk, detail: storageOk ? undefined : 'storage directory missing' });

    const migrations = await d1Query<{ id: string }>('SELECT id FROM schema_migrations ORDER BY id');
    const counts = await d1Query<Record<string, number>>(
      `SELECT
         (SELECT COUNT(*) FROM products)          AS products,
         (SELECT COUNT(*) FROM warehouses)        AS warehouses,
         (SELECT COUNT(*) FROM suppliers)         AS suppliers,
         (SELECT COUNT(*) FROM users)             AS users,
         (SELECT COUNT(*) FROM grn_receipts)      AS grns,
         (SELECT COUNT(*) FROM purchase_orders)   AS purchaseOrders,
         (SELECT COUNT(*) FROM stock_ledger)      AS stockLedgerRows,
         (SELECT COUNT(*) FROM dmr_import_rows)   AS dmrHistoricalRows,
         (SELECT COUNT(*) FROM approval_requests WHERE status = 'PENDING') AS pendingApprovals`
    );

    const status = checks.every((c) => c.ok) ? 'OK' : 'DEGRADED';
    return NextResponse.json({
      status,
      checks,
      migrations: { applied: migrations.length, latest: migrations[migrations.length - 1]?.id ?? null },
      counts: counts[0] ?? {},
      runtime: { node: process.version, uptimeSeconds: Math.round(process.uptime()) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
