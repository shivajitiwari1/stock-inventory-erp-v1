import { test, expect, type Page } from '@playwright/test';

const email = process.env.QA_COMPANY_ADMIN_EMAIL;
const password = process.env.QA_COMPANY_ADMIN_PASSWORD;

test.describe('Company admin browser flows', () => {
  test.skip(!email || !password, 'QA company admin credentials are not configured (QA_COMPANY_ADMIN_EMAIL / QA_COMPANY_ADMIN_PASSWORD)');

  async function login(page: Page) {
    await page.goto('/login');
    await page.getByPlaceholder('Enter your email').fill(email!);
    await page.getByPlaceholder('Enter your password').fill(password!);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL('**/dashboard', { timeout: 45_000 });
  }

  test('login reaches the dashboard without server errors', async ({ page }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', (r) => { if (r.status() >= 500) serverErrors.push(`${r.status()} ${r.url()}`); });

    await login(page);
    await expect(page).toHaveURL(/dashboard/);
    await expect(page.locator('body')).not.toContainText('Internal server error');
    expect(pageErrors, 'uncaught browser errors').toEqual([]);
    expect(serverErrors, 'API responses with status >= 500').toEqual([]);
  });

  test('key module pages render without 5xx responses', async ({ page }) => {
    await login(page);
    const serverErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('response', (r) => { if (r.status() >= 500) serverErrors.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    const pages = [
      '/dashboard', '/inventory', '/products', '/warehouses', '/stock-issues',
      '/material-return', '/purchase-orders', '/grn', '/rfq', '/quotations',
      '/dmr/mapping', '/ocr', '/reports', '/users', '/notifications',
    ];
    for (const path of pages) {
      await page.goto(path);
      await page.waitForLoadState('load');
      await page.waitForTimeout(1200);
      await expect(page.locator('body'), `${path} must not show a server error`).not.toContainText('Internal server error');
    }
    expect(serverErrors, 'API responses with status >= 500').toEqual([]);
    expect(pageErrors, 'uncaught browser errors').toEqual([]);
  });

  test('super admin login page renders its own form', async ({ page }) => {
    await page.goto('/super-admin/login');
    await expect(page.getByPlaceholder('admin@example.com')).toBeVisible();
    await expect(page.getByText(/Platform control panel/i)).toBeVisible();
  });

  test('mobile viewport keeps the login form usable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    await expect(page.getByPlaceholder('Enter your email')).toBeVisible();
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  });
});
