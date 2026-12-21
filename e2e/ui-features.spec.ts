import { test, expect } from '@playwright/test';

const GRN_ID = 'grn_1797729959884_0cc489e7';

test.describe('UI behaviour', () => {
  test('password visibility toggle switches the input type', async ({ page }) => {
    await page.goto('/login');
    const input = page.getByPlaceholder('Enter your password');
    await expect(input).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(input).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(input).toHaveAttribute('type', 'password');
  });

  test('every password field on the reset page has a toggle', async ({ page }) => {
    await page.goto('/reset-password');
    const toggles = page.getByRole('button', { name: /^(Show|Hide) password$/ });
    await expect(toggles).toHaveCount(2);
  });
});

test.describe('MRN print master data', () => {
  test('prints warehouse and PO names, never internal ids (BUG-003)', async ({ page }) => {
    const grn = await page.request.get(`/api/grn/${GRN_ID}`).then((r) => r.json());
    const warehouses = await page.request.get('/api/warehouses').then((r) => r.json());
    const warehouseName = (Array.isArray(warehouses) ? warehouses : []).find((w: { id: string }) => w.id === grn.warehouseId)?.name;
    test.skip(!warehouseName, 'GRN warehouse has no master record');

    await page.goto(`/grn/${GRN_ID}/mrn`);
    await expect(page.getByText('Warehouse', { exact: true })).toBeVisible();
    await expect(page.locator('body')).toContainText(String(warehouseName));
    await expect(page.locator('body')).not.toContainText(String(grn.warehouseId));
    if (grn.poId) await expect(page.locator('body')).not.toContainText(String(grn.poId));
  });
});
