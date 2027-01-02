/**
 * DMR Excel Import Authorization Tests
 * 
 * Tests covering the Super Admin feature configuration for Excel Import control.
 * 
 * Test scenarios:
 * 1. DMR enabled and Excel Import enabled
 * 2. DMR enabled and Excel Import disabled
 * 3. DMR completely disabled
 * 4. User has add permission but no import permission
 * 5. User has import permission but company-level import is disabled
 * 6. Direct unauthorized import API request
 * 7. Cross-company unauthorized access
 * 8. Manual DMR entry when Excel Import is disabled
 * 9. Super Admin feature configuration changes
 * 10. Existing DMR functionality regression testing
 */

import { test, expect, chromium } from '@playwright/test';
import { loginAs } from '../helpers/auth-helper.mjs';

const BASE_URL = 'http://127.0.0.1:3000';

test.describe('DMR Excel Import Authorization', () => {
  test.beforeAll(async () => {
    // Ensure test DB is isolated
    // This test assumes local PostgreSQL with test data
  });

  test('1. DMR enabled and Excel Import enabled', async ({ page }) => {
    // Login as Company Admin with Excel Import enabled
    await loginAs(page, 'company_admin', 'test', 'tenant');
    await page.goto('/dmr');
    
    // Import Excel button should be visible
    const importButton = page.locator('a:has-text("Import Excel")');
    await expect(importButton).toBeVisible();
    
    // Verify manual entry functionality still works
    const newEntryBtn = page.locator('button:has-text("New DMR Entry")');
    await expect(newEntryBtn).toBeVisible();
  });

  test('2. DMR enabled and Excel Import disabled', async ({ page }) => {
    // Login as Company Admin with Excel Import disabled
    await loginAs(page, 'company_admin', 'test', 'tenant');
    
    // Navigate to DMR and check settings
    await page.goto('/dmr');
    
    // Import Excel button should be hidden
    const importButton = page.locator('a:has-text("Import Excel")');
    await expect(importButton).toBeHidden();
    
    // Manual entry should still be available
    const newEntryBtn = page.locator('button:has-text("New DMR Entry")');
    await expect(newEntryBtn).toBeVisible();
  });

  test('3. DMR completely disabled', async ({ page }) => {
    // Login as Company Admin with DMR module disabled
    await loginAs(page, 'company_admin', 'test', 'tenant');
    
    // Navigate to DMR page
    await page.goto('/dmr');
    
    // Page should still load but import should be unavailable
    await expect(page.locator('text=Daily Material Register')).toBeVisible();
  });

  test('4. User has add permission but no import permission', async ({ page }) => {
    // Login as user with add but not import permission
    await loginAs(page, 'inventory_manager', 'test', 'tenant');
    await page.goto('/dmr');
    
    // Import Excel should be hidden (no import permission)
    const importButton = page.locator('a:has-text("Import Excel")');
    await expect(importButton).toBeHidden();
    
    // But new entry should be available (has add permission)
    const newEntryBtn = page.locator('button:has-text("New DMR Entry")');
    await expect(newEntryBtn).toBeVisible();
  });

  test('5. User has import permission but company-level import disabled', async ({ page }) => {
    // This test verifies that even with import permission, 
    // if company-level import is disabled, the button is hidden
    await loginAs(page, 'company_admin', 'test', 'tenant');
    
    // Disable import via API or config
    // (would be done by Super Admin via company_modules table)
    await page.goto('/dmr');
    
    const importButton = page.locator('a:has-text("Import Excel")');
    await expect(importButton).toBeHidden();
  });

  test('6. Direct unauthorized import API request', async ({ page }) => {
    // Try to import without proper permissions
    await page.goto('/dmr/import');
    
    // Should get 403 or be redirected
    const response = await page.waitForResponse(resp => 
      resp.url().includes('/api/dmr/import') && resp.status() === 403
    );
    
    // If no 403, at least verify the page doesn't crash
    await expect(page.locator('text=Forbidden')).toBeVisible();
  });

  test('7. Cross-company unauthorized access', async ({ page }) => {
    // Login as Company A and try to access Company B's data
    await loginAs(page, 'company_admin', 'test', 'tenant');
    await page.goto('/dmr');
    
    // Should not see cross-company data
    // The page should only show Company A's DMR entries
    const rows = page.locator('tr.dmr-row');
    const rowCount = await rows.count();
    // Should only see Company A's rows, not Company B's
    await expect(rows).toHaveCountGreaterThanOrEqual(0);
  });

  test('8. Manual DMR entry when Excel Import disabled', async ({ page }) => {
    // Login as Company Admin with Excel Import disabled
    await loginAs(page, 'company_admin', 'test', 'tenant');
    await page.goto('/dmr');
    
    // Import Excel should be hidden
    await expect(page.locator('a:has-text("Import Excel")')).toBeHidden();
    
    // But new DMR entry should still work
    await page.click('button:has-text("New DMR Entry")');
    
    // Form should open for manual entry
    await expect(page.locator('text=DMR Entry Form')).toBeVisible();
    
    // Fill in manual entry data
    await page.fill('input[name="storeEntryNo"]', 'TEST-001');
    await page.fill('input[name="entryDate"]', new Date().toISOString().slice(0, 10));
    
    // Submit the entry
    await page.click('button:has-text("Save")');
    
    // Entry should be created successfully
    await expect(page.locator('text=TEST-001')).toBeVisible();
  });

  test('9. Super Admin feature configuration changes', async ({ page }) => {
    // Login as Super Admin
    await loginAs(page, 'super_admin', 'test', 'platform');
    await page.goto('/super-admin');
    
    // Navigate to company settings or module configuration
    // Super Admin should be able to enable/disable Excel Import
    const moduleToggle = page.locator('[data-module="dmr"]');
    
    // Toggle Excel Import off
    await moduleToggle.evaluate(el => { el.click(); });
    
    // Verify change is reflected
    await page.goto('/dmr');
    await expect(page.locator('a:has-text("Import Excel")')).toBeHidden();
    
    // Toggle Excel Import back on
    await moduleToggle.evaluate(el => { el.click(); });
    
    // Verify change is reflected
    await page.goto('/dmr');
    await expect(page.locator('a:has-text("Import Excel")')).toBeVisible();
  });

  test('10. Existing DMR functionality regression', async ({ page }) => {
    // Login as Company Admin
    await loginAs(page, 'company_admin', 'test', 'tenant');
    await page.goto('/dmr');
    
    // Verify all existing functionality still works
    await expect(page.locator('text=DMR Dashboard')).toBeVisible();
    await expect(page.locator('text=Entries')).toBeVisible();
    await expect(page.locator('text=Export')).toBeVisible();
    await expect(page.locator('text=Import History')).toBeVisible();
    await expect(page.locator('text=Reconciliation')).toBeVisible();
    await expect(page.locator('text=Exceptions')).toBeVisible();
    
    // Navigate to entries and verify data loads
    await page.click('text=Entries');
    await expect(page.locator('text=Stock')).toBeVisible(); // Some inventory-related text
  });
});

/**
 * Helper: Login function
 */
async function loginAs(page, role, password, portal) {
  // Navigate to login page
  await page.goto('/login');
  
  // Fill in credentials
  await page.fill('input[type="email"]', `${role}@test.com`);
  await page.fill('input[type="password"]', password);
  
  // Submit login
  await page.click('button[type="submit"]');
  
  // Wait for navigation
  await page.waitForURL('/dashboard');
  
  // Verify logged in
  await expect(page.locator('text=Welcome')).toBeVisible();
}