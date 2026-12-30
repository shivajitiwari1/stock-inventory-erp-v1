/**
 * Central API authorization map (deny-by-default).
 * Every /api path must match a rule here or an explicit allowlist entry in
 * proxy.ts, otherwise the request is rejected with 403.
 */
export interface RouteRule {
  prefix: string;
  page: string;
  /** Restrict to platform-level roles when true. */
  platformOnly?: boolean;
  /** Subscription/module entitlement key (tenant APIs only). */
  moduleKey?: string;
}

export const API_ROUTE_RULES: RouteRule[] = [
  { prefix: '/api/admin/approval-policies', page: 'settings', moduleKey: 'approvals' },
  { prefix: '/api/admin/sequences', page: 'settings' },
  { prefix: '/api/company/export', page:'settings', moduleKey:'backup' },
  { prefix: '/api/company', page: 'dashboard' },
  { prefix: '/api/support/tickets', page: 'dashboard', moduleKey: 'support' },
  { prefix: '/api/documents', page: 'dashboard' },
  { prefix: '/api/files/ocr', page: 'ocr', moduleKey: 'ocr' },
  { prefix: '/api/files/mrn', page: 'grn', moduleKey: 'mrn' },
  { prefix: '/api/files/receipts', page: 'supply-receipts', moduleKey: 'grn' },
  { prefix: '/api/files/gate-entry', page: 'gate-entry', moduleKey: 'gate-entry' },
  { prefix: '/api/files', page: 'dashboard' },
  { prefix: '/api/products', page: 'products', moduleKey: 'masters' },
  { prefix: '/api/inventory', page: 'inventory', moduleKey: 'inventory' },
  { prefix: '/api/warehouses', page: 'warehouses', moduleKey: 'warehouses' },
  { prefix: '/api/bin-transfers', page: 'warehouses', moduleKey: 'warehouses' },
  { prefix: '/api/suppliers', page: 'suppliers', moduleKey: 'suppliers' },
  { prefix: '/api/contractors', page: 'contractors', moduleKey: 'masters' },
  { prefix: '/api/stock-movements', page: 'stock-management', moduleKey: 'inventory' },
  { prefix: '/api/stock-issues', page: 'stock-issues', moduleKey: 'mis' },
  { prefix: '/api/stock-transfers', page: 'stock-transfers', moduleKey: 'transfers' },
  { prefix: '/api/supply-receipts', page: 'supply-receipts', moduleKey: 'grn' },
  { prefix: '/api/users', page: 'users', moduleKey: 'users' },
  { prefix: '/api/roles', page: 'users', moduleKey: 'users' },
  { prefix: '/api/notifications', page: 'notifications', moduleKey: 'notifications' },
  { prefix: '/api/audit-logs', page: 'audit-logs' },
  { prefix: '/api/dashboard', page: 'dashboard', moduleKey: 'dashboard' },
  { prefix: '/api/reports', page: 'reports', moduleKey: 'reports' },
  { prefix: '/api/dmr', page: 'dmr', moduleKey: 'dmr' },
  { prefix: '/api/mreq', page: 'mreq', moduleKey: 'mreq' },
  { prefix: '/api/pr', page: 'pr', moduleKey: 'pr' },
  { prefix: '/api/po', page: 'po', moduleKey: 'po' },
  { prefix: '/api/purchase-returns', page: 'po', moduleKey: 'purchase-returns' },
  { prefix: '/api/supplier-invoices', page: 'po', moduleKey: 'invoices' },
  { prefix: '/api/payables', page: 'po', moduleKey: 'invoices' },
  { prefix: '/api/work-orders', page: 'po', moduleKey: 'invoices' },
  { prefix: '/api/contractor-bills', page: 'po', moduleKey: 'invoices' },
  { prefix: '/api/labour-bills', page: 'po', moduleKey: 'invoices' },
  { prefix: '/api/quality-inspections', page: 'grn', moduleKey: 'quality' },
  { prefix: '/api/grn', page: 'grn', moduleKey: 'grn' },
  { prefix: '/api/mrn', page: 'grn', moduleKey: 'mrn' },
  { prefix: '/api/gate-entries', page: 'gate-entry', moduleKey: 'gate-entry' },
  { prefix: '/api/approvals', page: 'approvals', moduleKey: 'approvals' },
  { prefix: '/api/rfqs', page: 'rfq', moduleKey: 'rfq' },
  { prefix: '/api/quotations', page: 'rfq', moduleKey: 'rfq' },
  { prefix: '/api/stock-adjustments', page: 'stock-management', moduleKey: 'adjustments' },
  { prefix: '/api/stock-counts', page: 'stock-management', moduleKey: 'counts' },
  { prefix: '/api/reservations', page: 'stock-issues', moduleKey: 'mis' },
  { prefix: '/api/material-returns', page: 'stock-issues', moduleKey: 'mrtn' },
  { prefix: '/api/consumption/reports', page: 'reports', moduleKey: 'reports' },
  { prefix: '/api/consumption', page: 'stock-issues', moduleKey: 'mis' },
  { prefix: '/api/stock-ledger', page: 'stock-management', moduleKey: 'inventory' },
  { prefix: '/api/health', page: 'settings' },
  { prefix: '/api/masters', page: 'settings', moduleKey: 'masters' },
  { prefix: '/api/tax-rates', page: 'dashboard' },
  { prefix: '/api/analytics', page: 'reports', moduleKey: 'reports' },
  { prefix: '/api/ocr', page: 'ocr', moduleKey: 'ocr' },
];

/** Session-authenticated endpoints that need no page permission. */
export const API_AUTH_ONLY = [
  '/api/auth/me',
  '/api/auth/logout',
  '/api/auth/change-password',
  '/api/company/modules',
  '/api/projects/context',
  '/api/projects/requests',
  '/api/projects/reconciliation',
  '/api/projects/dashboard',
];

/** Page paths mapped to the permission that guards their data. */
export const PAGE_ROUTE_RULES: RouteRule[] = [
  { prefix: '/admin/masters', page: 'settings', moduleKey: 'masters' },
  { prefix: '/admin/roles', page: 'users', moduleKey: 'users' },
  { prefix: '/admin/sequences', page: 'settings' },
  { prefix: '/po', page: 'po', moduleKey: 'po' },
  { prefix: '/purchaseorders', page: 'po', moduleKey: 'po' },
  { prefix: '/purchase-orders', page: 'po', moduleKey: 'po' },
  { prefix: '/purchaseorder', page: 'po', moduleKey: 'po' },
  { prefix: '/grn', page: 'grn', moduleKey: 'grn' },
  { prefix: '/company-support', page: 'dashboard', moduleKey: 'support' },
  { prefix: '/change-password', page: 'dashboard' },
  { prefix: '/products', page: 'products', moduleKey: 'masters' },
  { prefix: '/inventory', page: 'inventory', moduleKey: 'inventory' },
  { prefix: '/warehouses', page: 'warehouses', moduleKey: 'warehouses' },
  { prefix: '/bin-transfer', page: 'warehouses', moduleKey: 'warehouses' },
  { prefix: '/suppliers', page: 'suppliers', moduleKey: 'suppliers' },
  { prefix: '/contractors', page: 'contractors', moduleKey: 'masters' },
  { prefix: '/stock-management', page: 'stock-management', moduleKey: 'inventory' },
  { prefix: '/stock-issues', page: 'stock-issues', moduleKey: 'mis' },
  { prefix: '/stock-transfers', page: 'stock-transfers', moduleKey: 'transfers' },
  { prefix: '/supply-receipts', page: 'supply-receipts', moduleKey: 'grn' },
  { prefix: '/payables', page: 'po', moduleKey: 'invoices' },
  { prefix: '/work-orders', page: 'po', moduleKey: 'invoices' },
  { prefix: '/users', page: 'users', moduleKey: 'users' },
  { prefix: '/notifications', page: 'notifications', moduleKey: 'notifications' },
  { prefix: '/audit-logs', page: 'audit-logs' },
  { prefix: '/reports', page: 'reports', moduleKey: 'reports' },
  { prefix: '/purchase-reports', page: 'reports', moduleKey: 'reports' },
  { prefix: '/dmr-reports', page: 'reports', moduleKey: 'dmr' },
  { prefix: '/project-consumption', page: 'reports', moduleKey: 'reports' },
  { prefix: '/contractor-consumption', page: 'reports', moduleKey: 'reports' },
  { prefix: '/stock-valuation', page: 'reports', moduleKey: 'reports' },
  { prefix: '/supplier-reports', page: 'reports', moduleKey: 'reports' },
  { prefix: '/gst-freight-reports', page: 'reports', moduleKey: 'reports' },
  { prefix: '/payment-reports', page: 'reports', moduleKey: 'reports' },
  { prefix: '/ocr', page: 'ocr', moduleKey: 'ocr' },
  { prefix: '/alerts', page: 'alerts' },
  { prefix: '/dmr', page: 'dmr', moduleKey: 'dmr' },
  { prefix: '/dashboard', page: 'dashboard', moduleKey: 'dashboard' },
  { prefix: '/mreq', page: 'mreq', moduleKey: 'mreq' },
  { prefix: '/pr', page: 'pr', moduleKey: 'pr' },
  { prefix: '/gate-entry', page: 'gate-entry', moduleKey: 'gate-entry' },
  { prefix: '/approvals', page: 'approvals', moduleKey: 'approvals' },
  { prefix: '/approval-config', page: 'settings', moduleKey: 'approvals' },
  { prefix: '/pending-approvals', page: 'approvals', moduleKey: 'approvals' },
  { prefix: '/approval-history', page: 'approvals', moduleKey: 'approvals' },
  { prefix: '/stock-ledger', page: 'stock-management', moduleKey: 'inventory' },
  { prefix: '/stock-adjustment', page: 'stock-management', moduleKey: 'adjustments' },
  { prefix: '/stockadjustment', page: 'stock-management', moduleKey: 'adjustments' },
  { prefix: '/stock-adjustments', page: 'stock-management', moduleKey: 'adjustments' },
  { prefix: '/scrap-management', page: 'stock-management', moduleKey: 'adjustments' },
  { prefix: '/rfq', page: 'rfq', moduleKey: 'rfq' },
  { prefix: '/quotations', page: 'rfq', moduleKey: 'rfq' },
  { prefix: '/quotation-comparison', page: 'rfq', moduleKey: 'rfq' },
  { prefix: '/mrn', page: 'grn', moduleKey: 'mrn' },
  { prefix: '/reservations', page: 'stock-issues', moduleKey: 'mis' },
  { prefix: '/material-return', page: 'stock-issues', moduleKey: 'mrtn' },
  { prefix: '/consumption/reports', page: 'reports', moduleKey: 'reports' },
  { prefix: '/consumption', page: 'stock-issues', moduleKey: 'mis' },
  { prefix: '/physical-verification', page: 'stock-management', moduleKey: 'counts' },
  { prefix: '/purchase-return', page: 'po', moduleKey: 'purchase-returns' },
  { prefix: '/supplier-invoices', page: 'po', moduleKey: 'invoices' },
  { prefix: '/labour-billing', page: 'po', moduleKey: 'invoices' },
  { prefix: '/quality-inspection', page: 'grn', moduleKey: 'quality' },
  { prefix: '/health', page: 'settings' },
  { prefix: '/company-settings', page: 'settings' },
  { prefix: '/backup-restore', page: 'settings', moduleKey: 'backup' },
  { prefix: '/uoms', page: 'settings', moduleKey: 'masters' },
  { prefix: '/projects', page: 'settings', moduleKey: 'masters' },
  { prefix: '/departments', page: 'settings', moduleKey: 'masters' },
];

export function matchRule(pathname: string, rules: RouteRule[]): RouteRule | null {
  let best: RouteRule | null = null;
  for (const rule of rules) {
    if (pathname === rule.prefix || pathname.startsWith(rule.prefix + '/')) {
      if (!best || rule.prefix.length > best.prefix.length) best = rule;
    }
  }
  return best;
}

export function actionForMethod(method: string): string {
  switch (method) {
    case 'GET':
    case 'HEAD':
    case 'OPTIONS':
      return 'view';
    case 'POST':
      return 'add';
    case 'PUT':
    case 'PATCH':
      return 'edit';
    case 'DELETE':
      return 'delete';
    default:
      return 'view';
  }
}
