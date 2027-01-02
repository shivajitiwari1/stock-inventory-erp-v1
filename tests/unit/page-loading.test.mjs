// Run on Node 24+: node --test tests/unit/page-loading.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
test('pending navigation is invisible in the sidebar and retains authorization-friendly prefetch behavior', () => {
  const source = read('components/NavigationLink.tsx');
  assert.match(source, /useLinkStatus\(\)/);
  assert.match(source, /pending \? <span hidden aria-hidden="true" data-erp-route-pending="true"/);
  assert.doesNotMatch(source, /animate-spin|borderTopColor|role="status"/);
  assert.match(source, /prefetch = false/);
});
test('both workspaces show the same main-content loader while old content is hidden', () => {
  for (const path of ['components/AppShell.tsx', 'components/PlatformShell.tsx']) {
    assert.match(read(path), /<main[^>]*>\s*<PageLoader navigation\s*\/>/);
  }
  const css = read('app/globals.css');
  assert.match(css, /\.erp-navigation-loader\s*\{\s*display: none/);
  assert.match(css, /:has\(\[data-erp-route-pending="true"\]\) > main > :not\(\.erp-navigation-loader\)\s*\{\s*display: none !important/);
  assert.match(css, /:has\(\[data-erp-route-pending="true"\]\) > main > \.erp-navigation-loader\s*\{\s*display: flex/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(read('components/PlatformPanel.tsx'), /loading=\{!data&&!error\}/);
  assert.match(read('components/PlatformShell.tsx'), /loading\?<PageLoader\/>/);
});
test('initial loading blocks content until its first request settles, then leaves filter controls in place', () => {
  const src = read('components/PageLoader.tsx').match(/export function useInitialPageLoading[\s\S]*?\n\}/)[0].replace('export ', '');
  let state, initialized = false;
  function useState(value) {
    if (!initialized) { state = value; initialized = true; }
    return [state, value => { state = value; }];
  }
  const hook = new Function('useState', stripTypeScriptTypes(src) + '; return useInitialPageLoading;')(useState);
  assert.equal(hook(true), true);
  assert.equal(hook(true), true);
  assert.equal(hook(false), false);
  assert.equal(hook(true), false);
  initialized = false;
  assert.equal(hook(false), false);
});
const dataPages = [
  "app/approvals/page.tsx",
  "app/mreq/page.tsx",
  "app/pr/page.tsx",
  "app/rfq/page.tsx",
  "app/quotations/page.tsx",
  "app/po/page.tsx",
  "app/purchase-return/page.tsx",
  "app/gate-entry/page.tsx",
  "app/mrn/page.tsx",
  "app/grn/page.tsx",
  "app/quality-inspection/page.tsx",
  "app/inventory/page.tsx",
  "app/stock-ledger/page.tsx",
  "app/reservations/page.tsx",
  "app/stock-transfers/page.tsx",
  "app/physical-verification/page.tsx",
  "app/stock-issues/page.tsx",
  "app/material-return/page.tsx",
  "app/consumption/page.tsx",
  "app/ocr/page.tsx",
  "app/dmr/dashboard/page.tsx",
  "app/dmr/page.tsx",
  "app/dmr/import-history/page.tsx",
  "app/dmr/reconciliation/page.tsx",
  "app/dmr/mapping/page.tsx",
  "app/dmr/reports/page.tsx",
  "app/supplier-invoices/page.tsx",
  "app/reports/page.tsx",
  "app/products/page.tsx",
  "app/contractors/page.tsx",
  "app/suppliers/page.tsx",
  "app/warehouses/page.tsx",
  "app/users/page.tsx",
  "app/admin/roles/page.tsx",
  "app/admin/sequences/page.tsx",
  "app/audit-logs/page.tsx",
  "app/quotation-comparison/page.tsx",
  "app/approval-config/page.tsx"
];
for (const path of dataPages) {
  test(path + ' renders shared loader before main content', () => {
    assert.match(read(path), /if\s*\((?:initialLoading|loading|!data)\)\s*return\s*<PageLoader/);
  });
}
test('redirect stub upload-receipt renders the shared loader while redirecting to GRN', () => {
  const source = read('app/upload-receipt/page.tsx');
  assert.match(source, /router\.replace\('\/grn'\)/);
  assert.match(source, /return <PageLoader \/>/);
});
test('shared route implementations cover dashboard, approvals, reports, adjustments, master data and account', () => {
  for (const file of ['DashboardPage','ApprovalList','AdjustmentPage','RegisterReport','MasterCrud','CompanyAccount']) {
    assert.match(read('components/' + file + '.tsx'), /if\s*\((?:loading|initialLoading)\)\s*return\s*<PageLoader/);
  }
});
test('a failed list response releases the loader and provides a retry instead of false empty records', () => {
  for (const path of ['app/po/page.tsx','app/grn/page.tsx','app/mrn/page.tsx','app/stock-ledger/page.tsx']) {
    const source = read(path);
    assert.match(source, /if \(!res.ok\) throw new Error\('Unable to load page data'\)/);
    assert.match(source, /catch \{ setPageLoadError\(true\); \} finally \{\s*setLoading\(false\)/);
    assert.match(source, /if \(pageLoadError\) return <PageLoadError/);
  }
  assert.match(read('components/PageLoader.tsx'), /role="alert"/);
  assert.match(read('components/PageLoader.tsx'), /window.location.reload\(\)/);
});

test('removed physical receipt route preserves safe GRN redirect and shows page loader', () => {
  const source = read('app/upload-receipt/page.tsx');
  assert.match(source, /router\.replace\('\/grn'\)/);
  assert.match(source, /return <PageLoader/);
});
