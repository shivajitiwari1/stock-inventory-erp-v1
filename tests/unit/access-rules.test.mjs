// Run: node --test tests/unit/access-rules.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const asModule = (src) => import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(src, { mode: 'transform' })).toString('base64'));

const perms = await asModule(read('lib/routePermissions.ts'));
const menu = await asModule(read('lib/menu.ts'));
const rbac = await asModule(read('lib/rbac.ts')
  .replace("import { NextRequest, NextResponse } from 'next/server';", 'const NextRequest = class {}; const NextResponse = { json: (body: unknown, init?: unknown) => ({ body, init }) };')
  .replace("import { context } from './controlDb';", 'const context = () => ({ user: { portal: "tenant" } });'));

test('consumption report pages resolve to the reports page/module rule', () => {
  for (const path of ['/consumption/reports', '/consumption/reports/department', '/consumption/reports/location', '/consumption/reports/cost-centre', '/consumption/reports/project-cost']) {
    const pageRule = perms.matchRule(path, perms.PAGE_ROUTE_RULES);
    assert.ok(pageRule, `no page rule for ${path}`);
    assert.equal(pageRule.page, 'reports', `${path} page permission`);
    assert.equal(pageRule.moduleKey, 'reports', `${path} module`);
  }
  const apiRule = perms.matchRule('/api/consumption/reports', perms.API_ROUTE_RULES);
  assert.equal(apiRule.page, 'reports');
  assert.equal(apiRule.moduleKey, 'reports');
  assert.equal(perms.matchRule('/api/consumption', perms.API_ROUTE_RULES).page, 'stock-issues');
});

test('supplier-invoice, labour-billing and payable pages/APIs are routed', () => {
  for (const path of ['/supplier-invoices', '/payables', '/work-orders', '/labour-billing', '/payment-reports', '/quotation-comparison']) {
    const r = perms.matchRule(path, perms.PAGE_ROUTE_RULES);
    assert.ok(r, `no page rule for ${path}`);
  }
  for (const path of ['/api/contractor-bills', '/api/labour-bills', '/api/supplier-invoices', '/api/payables', '/api/reports/gst-summary', '/api/reports/department-consumption', '/api/consumption/reports']) {
    assert.ok(perms.matchRule(path, perms.API_ROUTE_RULES), `no API rule for ${path}`);
  }
});

test('every tenant menu link resolves to a page rule with its declared permission', () => {
  const items = menu.flattenMenu(menu.TENANT_MENU);
  assert.ok(items.length > 20);
  const missing = [];
  const mismatched = [];
  for (const item of items) {
    const href = item.href.split('?')[0];
    // proxy.ts lets every authenticated user open the profile tab regardless of
    // page permissions, so the menu's declared page for it is intentionally looser.
    if (item.href === '/company-settings?tab=profile') continue;
    const rule = perms.matchRule(href, perms.PAGE_ROUTE_RULES);
    if (!rule) { missing.push(item.href); continue; }
    if (item.permission?.page && rule.page !== item.permission.page) {
      mismatched.push(`${item.href}: menu=${item.permission.page} rule=${rule.page}`);
    }
  }
  assert.deepEqual(missing, []);
  assert.deepEqual(mismatched, []);
});

test('role action aliases let non-admin roles be granted workflow actions', () => {
  const user = (extra) => ({ id: 'u1', name: 'U', email: 'u@x', role: 'USER', status: 'ACTIVE', companyId: 'c1', portal: 'tenant', permissions: { po: { view: true, ...extra } } });
  assert.equal(rbac.can(user({ edit: true }), 'po', 'post'), true);
  assert.equal(rbac.can(user({ edit: true }), 'po', 'submit'), true);
  assert.equal(rbac.can(user({ edit: true }), 'po', 'cancel'), true);
  assert.equal(rbac.can(user({ edit: true }), 'po', 'issue'), true);
  assert.equal(rbac.can(user({ edit: true }), 'po', 'dispatch'), true);
  assert.equal(rbac.can(user({ edit: true }), 'po', 'receive'), true);
  assert.equal(rbac.can(user({ approve: true }), 'po', 'reject'), true);
  assert.equal(rbac.can(user({ approve: true }), 'po', 'reverse'), true);
  assert.equal(rbac.can(user({}), 'po', 'post'), false);
  assert.equal(rbac.can(user({ edit: true }), 'po', 'approve'), false);
  assert.equal(rbac.can(user({ view: true, add: true }), 'po', 'edit'), false);
  assert.equal(rbac.can({ ...user({}), role: 'ADMIN' }, 'po', 'reverse'), true);
  assert.equal(rbac.can({ ...user({}), portal: 'platform' }, 'po', 'view'), false);
  assert.equal(rbac.can({ ...user({ edit: true }), permissions: { po: { edit: true } } }, 'po', 'post'), false, 'view still required');
});

test('company menu follows the operational order and lists each page once', () => {
  const hrefs = menu.flattenMenu(menu.TENANT_MENU).map((i) => i.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  const inOrder = (...steps) => {
    const at = steps.map((h) => hrefs.indexOf(h));
    assert.ok(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])), steps.join(' > '));
  };
  inOrder('/products', '/mreq', '/pr', '/rfq', '/quotations', '/quotation-comparison', '/po', '/gate-entry', '/mrn', '/grn', '/quality-inspection', '/purchase-return', '/inventory', '/reservations', '/stock-issues', '/consumption', '/material-return', '/supplier-invoices', '/payables', '/payment-reports');
  inOrder('/contractors', '/work-orders', '/labour-billing', '/payables');
});
