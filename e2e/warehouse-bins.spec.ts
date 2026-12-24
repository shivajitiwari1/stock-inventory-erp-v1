import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const ORIGIN = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const apiHeaders = () => ({ Origin: ORIGIN, 'x-erp-csrf': fs.readFileSync('playwright/.auth/csrf.txt', 'utf8').trim() });
const QA_SCHEMA = process.env.QA_TENANT_SCHEMA || 'erp_tenant_acme_5ocv0_6c5bc454';
const stamp = Date.now();
const PREFIX = `QA-E2E-BIN-${stamp}`;

const lit = (v: string) => `'${String(v).replace(/'/g, "''")}'`;

async function adminSql(query: string) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error('SUPABASE_ACCESS_TOKEN required');
  const res = await fetch('https://api.supabase.com/v1/projects/istsylxeyaslswkfbbwp/database/query', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`adminSql failed: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json().catch(() => []);
  return (Array.isArray(data) ? data : [data]) as Array<Record<string, unknown>>;
}

test.describe('Warehouse, location and bin management', () => {
  test.afterAll(async () => {
    try {
      await adminSql(`DELETE FROM "${QA_SCHEMA}".bin_stock WHERE "binId" IN (SELECT id FROM "${QA_SCHEMA}".bins WHERE code LIKE ${lit(PREFIX + '%')})`);
      await adminSql(`DELETE FROM "${QA_SCHEMA}".stock_ledger WHERE "binId" IN (SELECT id FROM "${QA_SCHEMA}".bins WHERE code LIKE ${lit(PREFIX + '%')})`);
      await adminSql(`DELETE FROM "${QA_SCHEMA}".bins WHERE code LIKE ${lit(PREFIX + '%')}`);
      await adminSql(`DELETE FROM "${QA_SCHEMA}".warehouse_locations WHERE code LIKE ${lit(PREFIX + '%')}`);
      await adminSql(`DELETE FROM "${QA_SCHEMA}".bin_stock WHERE "productId" IN (SELECT id FROM "${QA_SCHEMA}".products WHERE name LIKE ${lit(PREFIX + '%')})`);
      await adminSql(`DELETE FROM "${QA_SCHEMA}".inventory WHERE "productId" IN (SELECT id FROM "${QA_SCHEMA}".products WHERE name LIKE ${lit(PREFIX + '%')})`);
      await adminSql(`DELETE FROM "${QA_SCHEMA}".stock_movements WHERE "productId" IN (SELECT id FROM "${QA_SCHEMA}".products WHERE name LIKE ${lit(PREFIX + '%')})`);
      await adminSql(`DELETE FROM "${QA_SCHEMA}".stock_ledger WHERE "productId" IN (SELECT id FROM "${QA_SCHEMA}".products WHERE name LIKE ${lit(PREFIX + '%')})`);
      await adminSql(`DELETE FROM "${QA_SCHEMA}".products WHERE name LIKE ${lit(PREFIX + '%')}`);
    } catch { /* cleanup is best-effort */ }
  });

  test('warehouse form requires a project and auto-selects the only project', async ({ page }) => {
    const ctx = await page.request.get('/api/projects/context').then((r) => r.json());
    const active = (ctx.projects || []).filter((p: { status?: string }) => p.status === 'ACTIVE');
    test.skip(!active.length, 'QA company has no active project');

    await page.goto('/warehouses');
    await page.getByRole('button', { name: /add warehouse/i }).first().click();

    const projectSelect = page.locator('form select').filter({ hasText: 'Select Project' });
    await expect(projectSelect).toHaveAttribute('required', '');
    if (active.length === 1) await expect(projectSelect).toHaveValue(active[0].id);

    // Manual usage entry is gone: capacity usage is derived from stock.
    await expect(page.getByPlaceholder('Current Usage')).toHaveCount(0);
    await expect(page.getByPlaceholder('Maximum Capacity')).toBeVisible();
  });

  test('capacity usage is calculated from stock and strict mode blocks overflow', async ({ page }) => {
    const warehouses = await page.request.get('/api/warehouses?includeArchived=1').then((r) => r.json());
    const wh = (warehouses as Array<Record<string, unknown>>).find((w) => w.status === 'ACTIVE');
    test.skip(!wh, 'QA company has no active warehouse');
    if (!wh) return;

    const baseline = Number(wh.computedUsage ?? 0);
    const original = { capacity: wh.capacity, enforcement: wh.enforcement, capacityMode: wh.capacityMode };
    try {
      const put = await page.request.put(`/api/warehouses/${wh.id}`, {
        headers: apiHeaders(),
        data: { capacity: baseline + 5, enforcement: 'STRICT', capacityMode: 'QUANTITY', warningThreshold: 80 },
      });
      expect(put.ok(), await put.text()).toBeTruthy();

      const mk = (suffix: string, qty: number) => page.request.post('/api/products', {
        headers: apiHeaders(),
        data: { name: `${PREFIX} Product ${suffix}`, unitType: 'PCS', warehouseId: wh.id, openingQuantity: qty },
      });

      const p1 = await mk('A', 3);
      expect(p1.ok(), await p1.text()).toBeTruthy();

      const list = await page.request.get('/api/warehouses?includeArchived=1').then((r) => r.json());
      const row = (list as Array<Record<string, unknown>>).find((w) => w.id === wh.id);
      expect(Number(row?.computedUsage)).toBe(baseline + 3);
      expect(Number(row?.remainingCapacity)).toBe(2);
      expect(Number(row?.utilizationPercent)).toBeGreaterThan(0);

      const p2 = await mk('B', 3);
      expect(p2.status()).toBe(409);

      const p3 = await mk('C', 2);
      expect(p3.ok(), await p3.text()).toBeTruthy();
    } finally {
      await page.request.put(`/api/warehouses/${wh.id}`, { headers: apiHeaders(), data: original });
    }
  });

  test('bin transfer moves stock between bins without changing warehouse totals', async ({ page }) => {
    const [seed] = await adminSql(
      `SELECT bs."binId", bs."productId", bs."availableQuantity", b."warehouseId", w."binTracking"
         FROM "${QA_SCHEMA}".bin_stock bs
         JOIN "${QA_SCHEMA}".bins b ON b.id = bs."binId"
         JOIN "${QA_SCHEMA}".warehouses w ON w.id = b."warehouseId"
        WHERE bs."availableQuantity" > 0 AND b."warehouseId" IS NOT NULL
        ORDER BY bs."availableQuantity" DESC LIMIT 1`
    );
    test.skip(!seed, 'No bin-tracked stock to move');

    const warehouseId = String(seed.warehouseId);
    const productId = String(seed.productId);
    const sourceBin = String(seed.binId);
    const qty = Math.min(2, Number(seed.availableQuantity));
    const previousTracking = Number(seed.binTracking ?? 0);

    const track = await page.request.put(`/api/warehouses/${warehouseId}`, { headers: apiHeaders(), data: { binTracking: 1 } });
    expect(track.ok(), await track.text()).toBeTruthy();

    let destBinId = '';
    let transferred = false;
    try {
      const locRes = await page.request.post('/api/masters/warehouse-locations', {
        headers: apiHeaders(),
        data: { code: `${PREFIX}-LOC`, name: 'QA Location', warehouseId },
      });
      expect(locRes.ok(), await locRes.text()).toBeTruthy();
      const loc = await locRes.json();

      const binRes = await page.request.post('/api/masters/bins', {
        headers: apiHeaders(),
        data: { code: `${PREFIX}-BIN`, name: 'QA Destination Bin', warehouseId, locationId: loc.id, binType: 'GENERAL' },
      });
      expect(binRes.ok(), await binRes.text()).toBeTruthy();
      const destBin = await binRes.json();
      destBinId = String(destBin.id);

      const invBefore = await adminSql(`SELECT COALESCE(SUM("totalQuantity"), 0) AS n FROM "${QA_SCHEMA}".inventory WHERE "warehouseId" = ${lit(warehouseId)}`);
      const reconBefore = await page.request.get('/api/bin-transfers').then((r) => r.json());
      const beforeRow = (reconBefore as Array<Record<string, unknown>>).find((r) => r.warehouseId === warehouseId);
      const baselineDifference = Number(beforeRow?.difference ?? 0);

      const t1 = await page.request.post('/api/bin-transfers', {
        headers: apiHeaders(),
        data: { fromBinId: sourceBin, toBinId: destBin.id, productId, quantity: qty },
      });
      expect(t1.ok(), await t1.text()).toBeTruthy();
      transferred = true;

      const dest = await page.request.get(`/api/bin-transfers?binId=${destBin.id}`).then((r) => r.json());
      expect(Number((dest as Array<Record<string, unknown>>)[0]?.availableQuantity)).toBe(qty);

      const invAfter = await adminSql(`SELECT COALESCE(SUM("totalQuantity"), 0) AS n FROM "${QA_SCHEMA}".inventory WHERE "warehouseId" = ${lit(warehouseId)}`);
      expect(String(invAfter[0].n)).toBe(String(invBefore[0].n));

      // A bin-to-bin transfer moves balances between bins only: any pre-existing
      // warehouse-level reconciliation difference must remain unchanged.
      const recon = await page.request.get('/api/bin-transfers').then((r) => r.json());
      const reconRow = (recon as Array<Record<string, unknown>>).find((r) => r.warehouseId === warehouseId);
      expect(Number(reconRow?.difference)).toBe(baselineDifference);

      // Over-transfer is rejected.
      const over = await page.request.post('/api/bin-transfers', {
        headers: apiHeaders(),
        data: { fromBinId: sourceBin, toBinId: destBin.id, productId, quantity: 999999 },
      });
      expect(over.status()).toBe(409);
    } finally {
      try {
        if (transferred && destBinId) {
          // Move it back so QA stock is restored even when an assertion failed.
          const back = await page.request.post('/api/bin-transfers', {
            headers: apiHeaders(),
            data: { fromBinId: destBinId, toBinId: sourceBin, productId, quantity: qty },
          });
          expect(back.ok(), await back.text()).toBeTruthy();
        }
      } finally {
        await page.request.put(`/api/warehouses/${warehouseId}`, { headers: apiHeaders(), data: { binTracking: previousTracking } });
      }
    }
  });
});
