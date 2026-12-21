import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

test.describe('OCR upload and review UI', () => {
  test('uploads an invoice, extracts text and shows it after reload', async ({ page }) => {
    const fileName = `qa-ocr-${Date.now()}.png`;
    const schema = process.env.QA_TENANT_SCHEMA || 'erp_tenant_acme_5ocv0_6c5bc454';
    let documentId = '';
    let storedPath = '';

    const adminSql = async (query: string) => {
      const res = await fetch('https://api.supabase.com/v1/projects/istsylxeyaslswkfbbwp/database/query', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    };

    try {
      await page.goto('/ocr');
      const uploadResponse = page.waitForResponse(
        (r) => r.url().includes('/api/ocr/documents') && r.request().method() === 'POST'
      );
      await page.locator('input[type="file"]').setInputFiles({
        name: fileName,
        mimeType: 'image/png',
        buffer: fs.readFileSync('e2e/fixtures/ocr-invoice.png'),
      });
      const uploaded = await (await uploadResponse).json();
      expect(uploaded.status, JSON.stringify(uploaded)).toBe('QUEUED');
      documentId = uploaded.id;
      storedPath = String(uploaded.url).replace('/api/files/', '');

      const row = page.getByRole('row', { name: new RegExp(fileName) });
      await expect(row).toBeVisible({ timeout: 30_000 });
      await row.click();

      // The detail polls while the document is queued, then shows the extraction.
      await expect(page.getByLabel(/Supplier \/ Party/)).toHaveValue(/QA Traders/, { timeout: 120_000 });
      await expect(page.getByLabel(/Total Amount/)).toHaveValue(/5432/);

      // Persistence: a full reload and re-open must show the same extraction.
      await page.reload();
      await page.getByRole('row', { name: new RegExp(fileName) }).click();
      await expect(page.getByLabel(/Supplier \/ Party/)).toHaveValue(/QA Traders/);
      await expect(page.locator('body')).toContainText(/page confidence/i);
    } finally {
      if (documentId) {
        await adminSql(`delete from ${schema}.ocr_jobs where "documentId"='${documentId}'`).catch(() => {});
        await adminSql(`delete from ${schema}.ocr_documents where id='${documentId}'`).catch(() => {});
      }
      if (storedPath) {
        const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        await sb.storage.from(process.env.SUPABASE_DOCUMENTS_BUCKET || 'erp-documents').remove([storedPath]).catch(() => {});
      }
    }
  });
});
