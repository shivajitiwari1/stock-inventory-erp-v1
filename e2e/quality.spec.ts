import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Accessibility (axe-core)', () => {
  for (const path of ['/dashboard', '/inventory', '/quotations', '/ocr']) {
    test(`no accessibility violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      // Wait for the shell (landmark) so axe scans the real page, not the loading spinner.
      await page.locator('main').waitFor({ timeout: 30_000 }).catch(() => {});
      await page.waitForTimeout(1000);
      const results = await new AxeBuilder({ page }).analyze();
      const byImpact = (impact: string) => results.violations.filter((v) => v.impact === impact);
      console.log(
        `${path}: ${results.violations.length} violation type(s)`,
        results.violations.map((v) => `${v.id}(${v.impact}, ${v.nodes.length})`).join(', ')
      );
      expect(byImpact('critical').map((v) => v.id), 'critical axe violations').toEqual([]);
      expect(byImpact('serious').map((v) => v.id), 'serious axe violations').toEqual([]);
    });
  }
});

test.describe('Responsive layout', () => {
  test('no horizontal page overflow across breakpoints', async ({ page }) => {
    const widths = [320, 375, 390, 430, 768, 1024, 1440];
    const paths = ['/dashboard', '/inventory', '/quotations', '/ocr', '/material-return'];
    const failures: string[] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of paths) {
        await page.goto(path);
        await page.waitForTimeout(700);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 2) failures.push(`${path} @ ${width}px: ${overflow}px`);
      }
    }
    console.log('overflow failures:', failures.length ? failures.join(' | ') : 'none');
    expect(failures).toEqual([]);
  });
});

test.describe('Load timing (local production build)', () => {
  test('records navigation and LCP timings', async ({ page }) => {
    for (const path of ['/dashboard', '/inventory']) {
      const started = Date.now();
      await page.goto(path);
      await page.waitForLoadState('networkidle').catch(() => {});
      const elapsed = Date.now() - started;
      const lcp = await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            let value = 0;
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) value = entry.startTime;
            }).observe({ type: 'largest-contentful-paint', buffered: true });
            setTimeout(() => resolve(value), 250);
          })
      );
      console.log(`${path}: navigation ${elapsed}ms, LCP ${Math.round(lcp)}ms`);
    }
  });
});
