import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

const ORIGIN = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const apiHeaders = () => ({ Origin: ORIGIN, 'x-erp-csrf': fs.readFileSync('playwright/.auth/csrf.txt', 'utf8').trim() });
const stamp = Date.now();
const today = new Date().toISOString().slice(0, 10);

/**
 * Maker-checker: approvals must be performed by a second user. The approver
 * session is minted by auth.setup.ts from a different ADMIN user in the QA
 * company, so this exercises the real self-approval guard instead of bypassing it.
 */
async function approverPost(path: string, data: unknown) {
  const state = JSON.parse(fs.readFileSync('playwright/.auth/approver.json', 'utf8')) as {
    cookies: Array<{ name: string; value: string }>;
  };
  const cookie = state.cookies.find((c) => c.name === 'erp_tenant_v2');
  if (!cookie) throw new Error('Approver session state is missing');
  const res = await fetch(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `erp_tenant_v2=${cookie.value}`,
      Origin: ORIGIN,
      'x-erp-csrf': fs.readFileSync('playwright/.auth/csrf-approver.txt', 'utf8').trim(),
    },
    body: JSON.stringify(data),
  });
  return { ok: res.ok, status: res.status, text: await res.text() };
}

async function lookup(page: Page, type: string, extra = '') {
  const res = await page.request.get(`/api/dmr/lookup?type=${type}${extra}`);
  expect(res.ok(), await res.text()).toBeTruthy();
  return res.json();
}

const QA_SCHEMA = process.env.QA_TENANT_SCHEMA || 'erp_tenant_acme_5ocv0_6c5bc454';
const QA_COMPANY = process.env.QA_COMPANY_ID || 'co_43cce44fb8905458b7317086';
async function adminSql(query: string) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error('SUPABASE_ACCESS_TOKEN required for QA project provisioning');
  const res = await fetch('https://api.supabase.com/v1/projects/istsylxeyaslswkfbbwp/database/query', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`adminSql failed: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json().catch(() => []);
  return (Array.isArray(data) ? data : [data]) as Array<Record<string, unknown>>;
}
const lit = (v: string) => `'${String(v).replace(/'/g, "''")}'`;

async function basePayload(page: Page) {
  let projects = await lookup(page, 'projects');
  if (!projects.length) {
    const pid = `qa_e2e_proj_${stamp}`;
    await adminSql(`INSERT INTO "${QA_SCHEMA}".projects (id, "companyId", code, name, status) VALUES (${lit(pid)}, ${lit(QA_COMPANY)}, ${lit(`QA-${stamp}`)}, 'QA-E2E Project', 'ACTIVE') ON CONFLICT DO NOTHING`);
    await adminSql(`UPDATE "${QA_SCHEMA}".warehouses SET "projectId" = ${lit(pid)}, shared = 0 WHERE id = (SELECT id FROM "${QA_SCHEMA}".warehouses ORDER BY "createdAt" ASC LIMIT 1)`);
    projects = await lookup(page, 'projects');
  }
  const warehouses = await lookup(page, 'warehouses', projects[0] ? `&projectId=${projects[0].id}` : '');
  const uoms = await lookup(page, 'uoms').catch(() => []);
  test.skip(!projects.length || !warehouses.length, 'QA company needs a project and warehouse');
  return { projectId: projects[0].id, warehouseId: warehouses[0].id, uom: uoms[0]?.code ? String(uoms[0].code) : 'NOS' };
}

test.afterAll(async () => {
  try {
    await adminSql(`DELETE FROM "${QA_SCHEMA}".transaction_documents WHERE "entityId" IN (SELECT id FROM "${QA_SCHEMA}".dmr_entries WHERE "billNo" LIKE 'QA-E2E-DMR-%')`);
    await adminSql(`DELETE FROM "${QA_SCHEMA}".grn_items WHERE "grnId" IN (SELECT id FROM "${QA_SCHEMA}".grn_receipts WHERE remarks LIKE 'QA-E2E-DMR-CONVERT-%')`);
    await adminSql(`DELETE FROM "${QA_SCHEMA}".grn_receipts WHERE remarks LIKE 'QA-E2E-DMR-CONVERT-%'`);
    await adminSql(`DELETE FROM "${QA_SCHEMA}".dmr_entries WHERE "billNo" LIKE 'QA-E2E-DMR-%'`);
    await adminSql(`UPDATE "${QA_SCHEMA}".warehouses SET "projectId" = NULL WHERE "projectId" LIKE 'qa_e2e_proj_%'`);
    await adminSql(`DELETE FROM "${QA_SCHEMA}".projects WHERE id LIKE 'qa_e2e_proj_%'`);
  } catch { /* cleanup is best-effort */ }
});

test.describe('Manual DMR entry (no Excel import required)', () => {
  test('create single-line entry from the UI and open its detail', async ({ page }) => {
    const { projectId, warehouseId, uom } = await basePayload(page);
    const products = await lookup(page, 'products');

    await page.goto('/dmr');
    await expect(page.getByRole('button', { name: /new dmr entry/i })).toBeVisible();
    await page.getByRole('button', { name: /new dmr entry/i }).click();

    const selectByLabel = (label: string) => page.locator(`xpath=//label[normalize-space()="${label}"]/following-sibling::select[1]`);
    await selectByLabel('Project Name *').selectOption(projectId);
    await page.waitForTimeout(300);
    await selectByLabel('Warehouse Name *').selectOption(warehouseId);

    await page.getByPlaceholder('Supplier name').last().fill(`QA-E2E-DMR Supplier ${stamp}`);
    await page.getByPlaceholder('Bill no').fill(`QA-E2E-DMR-${stamp}`);
    await page.getByPlaceholder('Material name').fill('QA-E2E-DMR Material');
    if (products.length) {
      await page.locator('xpath=//label[normalize-space()="Product / Material Code"]/following-sibling::select[1]').selectOption(String(products[0].id));
    }
    await page.getByPlaceholder('0.00', { exact: true }).first().fill('10');
    await page.getByPlaceholder('0.00', { exact: true }).nth(1).fill('100');
    await page.getByPlaceholder('e.g. NOS, KG, MT').fill(uom);
    await page.getByPlaceholder('0.00', { exact: true }).nth(1).fill('100');
    const gstField = page.getByLabel('GST %').first();
    await gstField.waitFor({ timeout: 15000 });
    await page.waitForTimeout(1000); // let the GST slab list settle
    if ((await gstField.evaluate((el) => el.tagName)) === 'SELECT') {
      const options = await gstField.locator('option').count();
      if (options > 1) await gstField.selectOption({ index: 1 });
    } else {
      await gstField.fill('18');
    }

    // Camera capture control exists (mobile capture UI).
    await expect(page.locator('input[capture="environment"]')).toHaveCount(1);

    await page.getByRole('button', { name: /save draft/i }).click();
    await expect(page.locator('text=DMR-')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/INR?\\s?1,180.00/)).toBeVisible();
  });

  test('multi-line calculations are decimal-safe and freight counts once', async ({ page }) => {
    const { projectId, warehouseId, uom } = await basePayload(page);
    const res = await page.request.post('/api/dmr/entries', {
      headers: apiHeaders(),
      data: {
        projectId, warehouseId, supplierName: `QA-E2E-DMR Supplier ${stamp}`,
        billNo: `QA-E2E-DMR-MULTI-${stamp}`, materialReceiptDate: today, freightAmount: 250,
        items: [
          { materialName: 'QA-E2E Line A', qty: '3', uom, rate: '33.335', discountPercent: '10', taxPercent: '18' },
          { materialName: 'QA-E2E Line B', qty: '2', uom, rate: '10', taxPercent: '5' },
        ],
      },
    });
    const body = await res.json();
    expect(res.ok(), JSON.stringify(body)).toBeTruthy();

    const detailRes = await page.request.get(`/api/dmr/entries/${body.id}`);
    const detail = await detailRes.json();
    // Line A: 3*33.335=100.005 -> 100.01 gross; -10% disc = 90.01 taxable (100.01-10.00); tax 18% = 16.20
    // Line B: 20.00 gross; tax 5% = 1.00
    expect(Number(detail.subtotal)).toBeCloseTo(120.01, 2);
    expect(Number(detail.taxAmount)).toBeCloseTo(17.2, 2);
    expect(Number(detail.totalAmount)).toBeCloseTo(120.01 - 10 + 17.2 + 250, 2);
  });

  test('duplicate receipt and duplicate GRN mapping are rejected', async ({ page }) => {
    const { projectId, warehouseId, uom } = await basePayload(page);
    const payload = {
      projectId, warehouseId, supplierName: `QA-E2E-DMR Supplier ${stamp}`,
      billNo: `QA-E2E-DMR-DUP-${stamp}`, challanNo: `QA-E2E-CH-${stamp}`,
      mrnNo: `QA-E2E-MRN-${stamp}`, materialReceiptDate: today,
      items: [{ materialName: 'QA-E2E Dup', qty: '1', uom, rate: '10' }],
    };
    const first = await page.request.post('/api/dmr/entries', { headers: apiHeaders(), data: payload });
    expect(first.ok(), await first.text()).toBeTruthy();

    const dup = await page.request.post('/api/dmr/entries', { headers: apiHeaders(), data: payload });
    expect(dup.ok()).toBeFalsy();
    const dupBody = await dup.json();
    expect(JSON.stringify(dupBody.fieldErrors ?? {})).toMatch(/duplicate/i);

    const grns = await lookup(page, 'grns');
    if (grns.length) {
      let mapped = false;
      for (const [idx, grn] of grns.entries()) {
        const grnPayload = { ...payload, billNo: `QA-E2E-DMR-GRN1-${stamp}-${idx}`, mrnNo: `QA-E2E-MRN-G1-${stamp}-${idx}`, challanNo: `QA-E2E-CH-G1-${stamp}-${idx}`, grnId: grn.id };
        const g1 = await page.request.post('/api/dmr/entries', { headers: apiHeaders(), data: grnPayload });
        if (!g1.ok()) continue;
        mapped = true;
        const g2 = await page.request.post('/api/dmr/entries', {
          headers: apiHeaders(),
          data: { ...grnPayload, billNo: `QA-E2E-DMR-GRN2-${stamp}-${idx}`, mrnNo: `QA-E2E-MRN-G2-${stamp}-${idx}`, challanNo: `QA-E2E-CH-G2-${stamp}-${idx}` },
        });
        expect(g2.ok()).toBeFalsy();
        break;
      }
      expect(mapped, 'expected at least one unmapped GRN for duplicate-mapping check').toBeTruthy();
    }
  });

  test('draft edit, submit, approve, locked-after-approval, reject cycle', async ({ page }) => {
    const { projectId, warehouseId, uom } = await basePayload(page);
    const created = await page.request.post('/api/dmr/entries', {
      headers: apiHeaders(),
      data: {
        projectId, warehouseId, supplierName: `QA-E2E-DMR Supplier ${stamp}`,
        billNo: `QA-E2E-DMR-FLOW-${stamp}`, materialReceiptDate: today,
        items: [{ materialName: 'QA-E2E Flow', qty: '1', uom, rate: '50' }],
      },
    });
    const { id } = await created.json();

    const edited = await page.request.put(`/api/dmr/entries/${id}`, {
      headers: apiHeaders(),
      data: {
        projectId, warehouseId, supplierName: `QA-E2E-DMR Supplier ${stamp}`,
        billNo: `QA-E2E-DMR-FLOW-${stamp}`, materialReceiptDate: today,
        items: [{ materialName: 'QA-E2E Flow Edited', qty: '2', uom, rate: '50' }],
      },
    });
    expect(edited.ok(), await edited.text()).toBeTruthy();

    const submitted = await page.request.post(`/api/dmr/entries/${id}`, { headers: apiHeaders(), data: { action: 'submit' } });
    expect(submitted.ok(), await submitted.text()).toBeTruthy();

    const rejected = await page.request.post(`/api/dmr/entries/${id}`, { headers: apiHeaders(), data: { action: 'reject', reason: 'QA-E2E rejection check' } });
    expect(rejected.ok(), await rejected.text()).toBeTruthy();

    const resubmitted = await page.request.post(`/api/dmr/entries/${id}`, { headers: apiHeaders(), data: { action: 'submit' } });
    expect(resubmitted.ok(), await resubmitted.text()).toBeTruthy();

    const selfApproval = await page.request.post(`/api/dmr/entries/${id}`, { headers: apiHeaders(), data: { action: 'approve' } });
    expect(selfApproval.status()).toBe(403);
    expect(await selfApproval.text()).toMatch(/self-approval/i);

    const approved = await approverPost(`/api/dmr/entries/${id}`, { action: 'approve' });
    expect(approved.ok, approved.text).toBeTruthy();

    const lockedEdit = await page.request.put(`/api/dmr/entries/${id}`, {
      headers: apiHeaders(),
      data: {
        projectId, warehouseId, supplierName: `QA-E2E-DMR Supplier ${stamp}`,
        billNo: `QA-E2E-DMR-FLOW-${stamp}`, materialReceiptDate: today,
        items: [{ materialName: 'QA-E2E Flow', qty: '1', uom, rate: '50' }],
      },
    });
    expect(lockedEdit.ok()).toBeFalsy();
    expect(lockedEdit.status()).toBe(409);

    const del = await page.request.delete(`/api/dmr/entries/${id}`, { headers: apiHeaders() });
    expect(del.ok()).toBeFalsy(); // approved records cannot be deleted
  });

  test('draft deletion, document upload/delete, and exports', async ({ page }) => {
    const { projectId, warehouseId, uom } = await basePayload(page);
    const created = await page.request.post('/api/dmr/entries', {
      headers: apiHeaders(),
      data: {
        projectId, warehouseId, supplierName: `QA-E2E-DMR Supplier ${stamp}`,
        billNo: `QA-E2E-DMR-DEL-${stamp}`, materialReceiptDate: today,
        items: [{ materialName: 'QA-E2E Delete Me', qty: '1', uom, rate: '10' }],
      },
    });
    const { id } = await created.json();

    // Upload a supporting document against this exact record.
    const upload = await page.request.post('/api/documents', {
      headers: apiHeaders(),
      multipart: {
        entityType: 'dmr', entityId: id, category: 'SUPPLIER_INVOICE',
        file: { name: `qa-dmr-${stamp}.txt.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 QA-E2E') },
      },
    });
    expect(upload.ok(), await upload.text()).toBeTruthy();
    const listed = await page.request.get(`/api/documents?entityType=dmr&entityId=${id}`).then((r) => r.json());
    expect(listed.length).toBe(1);

    const delDoc = await page.request.delete(`/api/documents?id=${listed[0].id}`, { headers: apiHeaders() });
    expect(delDoc.ok(), await delDoc.text()).toBeTruthy();
    const listedAfter = await page.request.get(`/api/documents?entityType=dmr&entityId=${id}`).then((r) => r.json());
    expect(listedAfter.length).toBe(0);

    const delEntry = await page.request.delete(`/api/dmr/entries/${id}`, { headers: apiHeaders() });
    expect(delEntry.ok(), await delEntry.text()).toBeTruthy();
    const gone = await page.request.get(`/api/dmr/entries/${id}`);
    expect(gone.status()).toBe(404);

    const xlsx = await page.request.get(`/api/dmr/export?format=xlsx&search=QA-E2E-DMR-Supplier-${stamp}`);
    expect(xlsx.ok()).toBeTruthy();
    expect(xlsx.headers()['content-type']).toContain('spreadsheetml');
    const pdf = await page.request.get(`/api/dmr/export?format=pdf&search=QA-E2E-DMR-Supplier-${stamp}`);
    expect(pdf.ok()).toBeTruthy();
    const pdfBody = await pdf.body();
    expect(pdfBody.subarray(0, 4).toString()).toBe('%PDF');
  });

  test('warehouse lookup is scoped to the selected project', async ({ page }) => {
    const projects = await lookup(page, 'projects');
    test.skip(projects.length < 1, 'No projects in QA company');
    const first = await lookup(page, 'warehouses', `&projectId=${projects[0].id}`);
    const all = await lookup(page, 'warehouses');
    for (const w of first) {
      expect(!w.projectId || String(w.projectId) === String(projects[0].id) || Number(w.shared ?? 0) === 1).toBeTruthy();
    }
    expect(first.length).toBeLessThanOrEqual(all.length);
  });

  test('convert approved entry creates DRAFT GRN only (no stock posting)', async ({ page }) => {
    const { projectId, warehouseId } = await basePayload(page);
    const products = await lookup(page, 'products');
    test.skip(!products.length, 'No product master in QA company');

    const created = await page.request.post('/api/dmr/entries', {
      headers: apiHeaders(),
      data: {
        projectId, warehouseId, supplierName: `QA-E2E-DMR Supplier ${stamp}`,
        billNo: `QA-E2E-DMR-CONV-${stamp}`, materialReceiptDate: today,
        remarks: `QA-E2E-DMR-CONVERT-${stamp}`,
        items: [{ productId: products[0].id, qty: '1', rate: '10' }],
      },
    });
    const { id } = await created.json();
    const submitted = await page.request.post(`/api/dmr/entries/${id}`, { headers: apiHeaders(), data: { action: 'submit' } });
    expect(submitted.ok(), await submitted.text()).toBeTruthy();
    const approved = await approverPost(`/api/dmr/entries/${id}`, { action: 'approve' });
    expect(approved.ok, approved.text).toBeTruthy();
    const conv = await page.request.post(`/api/dmr/entries/${id}`, { headers: apiHeaders(), data: { action: 'convert-to-grn' } });
    const convBody = await conv.json();
    expect(conv.ok(), JSON.stringify(convBody)).toBeTruthy();
    expect(convBody.grnNo).toMatch(/^GRN-/);

    const grn = await page.request.get(`/api/grn/${convBody.grnId}`).then((r) => r.json()).catch(() => null);
    expect(grn?.status).toBe('DRAFT');

    const again = await page.request.post(`/api/dmr/entries/${id}`, { headers: apiHeaders(), data: { action: 'convert-to-grn' } });
    expect(again.ok()).toBeFalsy();
  });
});
