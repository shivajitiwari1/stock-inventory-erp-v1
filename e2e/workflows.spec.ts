import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const ORIGIN = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
const apiHeaders = () => ({ Origin: ORIGIN, 'x-erp-csrf': fs.readFileSync('playwright/.auth/csrf.txt', 'utf8').trim() });

test.describe('Document workflows in the browser', () => {
  test('quotation draft shows Subtotal, GST and Grand total (BUG-004)', async ({ page }) => {
    const products = await page.request.get('/api/products').then((r) => r.json());
    const productId = (Array.isArray(products) ? products : products.rows ?? [])[0]?.id;
    test.skip(!productId, 'No product available in the QA company');

    const created = await page.request.post('/api/rfqs', {
      headers: apiHeaders(),
      data: { title: `QA-E2E-RFQ-${Date.now()}`, items: [{ productId, quantity: 10 }] },
    });
    const createdBody = await created.text();
    expect(created.ok(), createdBody).toBeTruthy();
    const rfqId = JSON.parse(createdBody).id as string;

    // Only submitted/approved RFQs are offered in the quotation form.
    const submit = await page.request.post(`/api/rfqs/${rfqId}`, { headers: apiHeaders(), data: { action: 'submit' } });
    expect(submit.ok(), await submit.text()).toBeTruthy();

    await page.goto('/quotations');
    await page.getByRole('button', { name: /new quotation/i }).click();
    await page.getByLabel('Select RFQ').selectOption(rfqId);
    const numbers = page.getByRole('spinbutton');
    await numbers.nth(0).fill('10');
    await numbers.nth(1).fill('7');
    await numbers.nth(2).fill('18');

    const totals = page.locator('dl');
    await expect(totals).toContainText('Subtotal');
    await expect(totals).toContainText('₹70.00');
    await expect(totals).toContainText('GST');
    await expect(totals).toContainText('₹12.60');
    await expect(totals).toContainText('Grand total');
    await expect(totals).toContainText('₹82.60');
  });

  test('return form offers the remaining eligible quantity (BUG-007)', async ({ page }) => {
    const products = await page.request.get('/api/products').then((r) => r.json());
    const warehouses = await page.request.get('/api/warehouses').then((r) => r.json());
    const contractors = await page.request.get('/api/contractors').then((r) => r.json());
    const contractor = (Array.isArray(contractors) ? contractors : contractors.rows ?? [])[0];
    const warehouse = (Array.isArray(warehouses) ? warehouses : [])[0];
    const productName = `QA-E2E-Return-${Date.now()}`;
    test.skip(!warehouse || !contractor, 'warehouse or contractor missing');

    const productRes = await page.request.post('/api/products', {
      headers: apiHeaders(),
      data: { name: productName, unitType: 'PCS', openingQuantity: 5, warehouseId: warehouse.id, minQuantity: 1 },
    });
    const product = await productRes.json();
    expect(productRes.ok(), JSON.stringify(product)).toBeTruthy();

    const issueRes = await page.request.post('/api/stock-issues', {
      headers: apiHeaders(),
      data: {
        productId: product.id, warehouseId: warehouse.id, quantity: 2,
        contractorId: contractor.id, contractorName: contractor.name,
        issueDate: new Date().toISOString().slice(0, 10),
      },
    });
    const issue = await issueRes.json();
    expect(issueRes.ok(), JSON.stringify(issue)).toBeTruthy();

    const returnRes = await page.request.post('/api/material-returns', {
      headers: apiHeaders(),
      data: { issueId: issue.id, items: [{ productId: product.id, warehouseId: warehouse.id, quantity: 1, conditionState: 'USABLE' }] },
    });
    expect(returnRes.ok(), await returnRes.text()).toBeTruthy();

    try {
      await page.goto('/material-return');
      await page.getByRole('button', { name: /new return/i }).click();
      const issueSelect = page.locator('select').first();
      await issueSelect.selectOption(issue.id);
      const optionText = await issueSelect.locator(`option[value="${issue.id}"]`).textContent();
      expect(optionText).toContain('remaining 1');
      await expect(page.locator('input[type="number"]').first()).toHaveValue('1');
    } finally {
      // Synthetic QA data only: reverse the scenario and remove it.
      const s = process.env.QA_TENANT_SCHEMA || 'erp_tenant_acme_5ocv0_6c5bc454';
      const adminSql = async (query: string) => {
        const res = await fetch('https://api.supabase.com/v1/projects/istsylxeyaslswkfbbwp/database/query', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
          body: JSON.stringify({ query }),
        });
        if (!res.ok) throw new Error(await res.text());
      };
      await adminSql(`delete from ${s}.material_return_items where "returnId" in (select id from ${s}.material_returns where "issueId"='${issue.id}')`);
      await adminSql(`delete from ${s}.material_returns where "issueId"='${issue.id}'`);
      await adminSql(`delete from ${s}.stock_issues where id='${issue.id}'`);
      await adminSql(`delete from ${s}.stock_movements where "productId"='${product.id}'`);
      await adminSql(`delete from ${s}.stock_ledger where "productId"='${product.id}'`);
      await adminSql(`delete from ${s}.inventory where "productId"='${product.id}'`);
      await adminSql(`delete from ${s}.products where id='${product.id}'`);
    }
  });

  test('cancelled MREQ shows cancelled, not pending (BUG-008)', async ({ page }) => {
    const products = await page.request.get('/api/products').then((r) => r.json());
    const productId = (Array.isArray(products) ? products : products.rows ?? [])[0]?.id;
    test.skip(!productId, 'No product available in the QA company');

    const created = await page.request.post('/api/mreq', {
      headers: apiHeaders(),
      data: { purpose: `QA-E2E-MREQ-${Date.now()}`, items: [{ productId, requestedQty: 1 }] },
    });
    const createdBody = await created.text();
    expect(created.ok(), createdBody).toBeTruthy();
    const { id, docNo } = JSON.parse(createdBody);

    const submit = await page.request.post(`/api/mreq/${id}`, { headers: apiHeaders(), data: { action: 'submit' } });
    expect(submit.ok(), await submit.text()).toBeTruthy();
    const cancel = await page.request.post(`/api/mreq/${id}`, { headers: apiHeaders(), data: { action: 'cancel' } });
    expect(cancel.ok(), await cancel.text()).toBeTruthy();

    await page.goto('/mreq');
    await page.getByRole('row', { name: new RegExp(String(docNo)) }).click();
    const history = page.locator('div', { has: page.getByRole('heading', { name: /approval history/i }) }).last();
    await expect(history).toBeVisible();
    await expect(history).toContainText('cancelled');
    await expect(history).not.toContainText('pending');
  });
});
