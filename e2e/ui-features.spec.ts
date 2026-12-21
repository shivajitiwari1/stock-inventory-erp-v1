import { test, expect, type Page } from '@playwright/test';

const email = process.env.QA_COMPANY_ADMIN_EMAIL;
const password = process.env.QA_COMPANY_ADMIN_PASSWORD;
const GRN_ID = 'grn_1797729959884_0cc489e7';

async function login(page: Page) {
  await page.goto('/login');
  await page.getByPlaceholder('Enter your email').fill(email!);
  await page.getByPlaceholder('Enter your password').fill(password!);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL('**/dashboard', { timeout: 45_000 });
}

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
  test.skip(!email || !password, 'QA company admin credentials are not configured');

  test('prints warehouse and PO names, never internal ids (BUG-003)', async ({ page }) => {
    await login(page);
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
