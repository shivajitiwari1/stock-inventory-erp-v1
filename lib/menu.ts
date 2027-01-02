/**
 * Centralized menu registry for the two authentication portals:
 *  - PLATFORM (Super Admin) portal: SaaS platform management (PART A).
 *  - COMPANY (Company Admin) portal: company operations only (PART B).
 *
 * Every menu item is linked to an actual route. Visibility is decided at
 * runtime from the signed-in user (role / permissions), the company
 * subscription (plan + enabled modules) and company status.
 */

/* ========================================================== */
/* Type definitions                                             */
/* ========================================================== */

export type Portal = 'platform' | 'tenant';

export type IconKey =
  | 'home' | 'building' | 'creditCard' | 'lifeBuoy' | 'globe' | 'shield'
  | 'user' | 'check' | 'briefcase' | 'package' | 'warehouse' | 'repeat'
  | 'fileText' | 'barChart' | 'database' | 'settings' | 'layers' | 'users'
  | 'search' | 'upload' | 'alert' | 'truck' | 'clipboard' | 'book'
  | 'tag' | 'mapPin' | 'lifeBuoy' | 'creditCard' | 'lifeBuoy' | 'bell';

export interface MenuItemDef {
  href: string;
  label: string;
  icon: IconKey;
  permission?: { page: string; action?: string };
  moduleKey?: string;
  keywords?: string[];
  /** Exact match only (for dashboards). */
  exact?: boolean;
}

export interface MenuGroupDef {
  key: string;
  label: string;
  icon: IconKey;
  items: MenuItemDef[];
}

/* ========================================================== */
/* PLATFORM (Super Admin) MENU – trimmed per spec Section 12  */
/* ========================================================== */

// Groups and items follow the order the work is done: set up, buy, receive,
// store, issue, pay, report. Group placement does not affect permissions.
export const TENANT_MENU: MenuGroupDef[] = [
  {
    key: 'dashboard', label: 'Dashboard', icon: 'home',
    items: [
      { href: '/dashboard', label: 'Company Dashboard', icon: 'home', permission: { page: 'dashboard' }, exact: true, keywords: ['stock', 'valuation', 'pending', 'low stock', 'recent'] },
    ],
  },
  {
    key: 'approvals', label: 'My Approvals', icon: 'check',
    items: [
      { href: '/pending-approvals', label: 'Pending Approvals', icon: 'check', permission: { page: 'approvals' }, keywords: ['inbox', 'waiting'] },
      { href: '/approvals', label: 'Approval Inbox', icon: 'clipboard', permission: { page: 'approvals' }, keywords: ['submitted', 'requests', 'my requests'] },
      { href: '/approval-history', label: 'Approval History', icon: 'fileText', permission: { page: 'approvals' } },
    ],
  },
  {
    key: 'masters', label: 'Master Data', icon: 'database',
    items: [
      { href: '/projects', label: 'Projects', icon: 'layers', permission: { page: 'settings' } },
      { href: '/departments', label: 'Departments', icon: 'building', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=work-locations', label: 'Work Locations', icon: 'mapPin', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=cost_centres', label: 'Cost Centres', icon: 'briefcase', permission: { page: 'settings' } },
      { href: '/warehouses', label: 'Warehouses', icon: 'warehouse', permission: { page: 'warehouses' } },
      { href: '/admin/masters?entity=warehouse-locations', label: 'Warehouse Locations', icon: 'mapPin', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=bins', label: 'Bins / Locations', icon: 'mapPin', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=categories', label: 'Material Categories', icon: 'layers', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=brands', label: 'Brands', icon: 'tag', permission: { page: 'settings' } },
      { href: '/uoms', label: 'Units of Measure (UOM)', icon: 'tag', permission: { page: 'settings' } },
      { href: '/products', label: 'Materials / Products', icon: 'package', permission: { page: 'products' } },
      { href: '/suppliers', label: 'Suppliers', icon: 'users', permission: { page: 'suppliers' } },
      { href: '/contractors', label: 'Contractors', icon: 'users', permission: {page: 'contractors'} },
      { href: '/admin/masters?entity=taxes', label: 'Tax Configuration', icon: 'fileText', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=payment-terms', label: 'Payment Terms', icon: 'creditCard', permission: { page: 'settings' } },
    ],
  },
  {
    key: 'procurement', label: 'Procurement', icon: 'briefcase',
    items: [
      { href: '/mreq', label: 'Material Requisition (MREQ)', icon: 'fileText', permission: { page: 'mreq' } },
      { href: '/pr', label: 'Purchase Requisition (PR)', icon: 'fileText', permission: { page: 'pr' } },
      { href: '/rfq', label: 'Request for Quotation (RFQ)', icon: 'fileText', permission: { page: 'rfq' } },
      { href: '/quotations', label: 'Supplier Quotations', icon: 'fileText', permission: { page: 'rfq' } },
      { href: '/quotation-comparison', label: 'Quotation Comparison', icon: 'layers', permission: { page: 'rfq' } },
      { href: '/po', label: 'Purchase Orders (PO)', icon: 'fileText', permission: { page: 'po' } },
    ],
  },
  {
    key: 'receipts', label: 'Material Receipts', icon: 'truck',
    items: [
      { href: '/gate-entry', label: 'Gate Entry', icon: 'truck', permission: { page: 'gate-entry' } },
      { href: '/ocr', label: 'OCR Processing', icon: 'search', permission: { page: 'ocr' }, keywords: ['scan'] },
      { href: '/mrn', label: 'Material Received Note (MRN)', icon: 'fileText', permission: { page: 'grn' } },
      { href: '/grn', label: 'Goods Receipt Note (GRN)', icon: 'package', permission: { page: 'grn' } },
      { href: '/quality-inspection', label: 'Quality Inspection', icon: 'check', permission: { page: 'grn' } },
      { href: '/purchase-return', label: 'Purchase Return', icon: 'repeat', permission: { page: 'po' } },
    ],
  },
  {
    key: 'dmr', label: 'DMR Register', icon: 'book',
    items: [
      { href: '/dmr', label: 'Daily Material Register', icon: 'book', permission: { page: 'dmr' } },
      { href: '/dmr/import', label: 'Import DMR', icon: 'upload', permission: { page: 'dmr' } },
      { href: '/dmr/import-history', label: 'Import History', icon: 'database', permission: { page: 'dmr' } },
      { href: '/dmr/mapping', label: 'MRN / GRN Mapping', icon: 'layers', permission: { page: 'dmr' } },
      { href: '/dmr/reconciliation', label: 'Reconciliation', icon: 'check', permission: { page: 'dmr' } },
      { href: '/dmr/exceptions', label: 'Exceptions', icon: 'alert', permission: { page: 'dmr' } },
      { href: '/dmr/dashboard', label: 'DMR Dashboard', icon: 'barChart', permission: { page: 'dmr' } },
      { href: '/dmr/reports', label: 'DMR Reports', icon: 'fileText', permission: { page: 'dmr' } },
    ],
  },
  {
    key: 'inventory', label: 'Inventory & Warehouses', icon: 'warehouse',
    items: [
      { href: '/inventory', label: 'Current Stock', icon: 'package', permission: { page: 'inventory' } },
      { href: '/stock-ledger', label: 'Stock Ledger', icon: 'book', permission: { page: 'stock-management' } },
      { href: '/stock-transfers', label: 'Stock Transfers', icon: 'repeat', permission: { page: 'stock-transfers' } },
      { href: '/bin-transfer', label: 'Bin Transfer', icon: 'layers', permission: { page: 'warehouses' } },
      { href: '/physical-verification', label: 'Physical Stock Verification', icon: 'search', permission: { page: 'stock-management' } },
      { href: '/stock-adjustment', label: 'Stock Adjustment', icon: 'settings', permission: { page: 'stock-management' } },
      { href: '/scrap-management', label: 'Damaged / Rejected / Scrap', icon: 'alert', permission: { page: 'stock-management' } },
    ],
  },
  {
    key: 'issues', label: 'Material Issues & Returns', icon: 'repeat',
    items: [
      { href: '/reservations', label: 'Stock Reservations', icon: 'clipboard', permission: { page: 'stock-issues' } },
      { href: '/stock-issues', label: 'Material Issue Slip (MIS)', icon: 'fileText', permission: { page: 'stock-issues' } },
      { href: '/consumption', label: 'Material Consumption', icon: 'barChart', permission: { page: 'stock-issues' } },
      { href: '/material-return', label: 'Material Return Note', icon: 'repeat', permission: { page: 'stock-issues' } },
    ],
  },
  {
    key: 'invoices', label: 'Billing & Payments', icon: 'creditCard',
    items: [
      { href: '/supplier-invoices', label: 'Supplier Invoices', icon: 'fileText', permission: { page: 'po' } },
      { href: '/work-orders', label: 'Work Orders & Bills', icon: 'briefcase', permission: { page: 'po' } },
      { href: '/labour-billing', label: 'Labour Billing', icon: 'fileText', permission: { page: 'po' } },
      { href: '/payables', label: 'Accounts Payable', icon: 'creditCard', permission: { page: 'po' } },
    ],
  },
  {
    key: 'reports', label: 'Reports & MIS', icon: 'barChart',
    items: [
      { href: '/purchase-reports', label: 'Procurement / PO Reports', icon: 'briefcase', permission: { page: 'reports' } },
      { href: '/supplier-reports', label: 'Supplier Performance', icon: 'users', permission: { page: 'reports' } },
      { href: '/reports', label: 'Inventory Reports', icon: 'barChart', permission: { page: 'reports' } },
      { href: '/stock-valuation', label: 'Stock Ageing & Valuation', icon: 'tag', permission: { page: 'reports' } },
      { href: '/consumption/reports', label: 'Inventory & Project Reports', icon: 'barChart', permission: { page: 'reports' } },
      { href: '/project-consumption', label: 'Project Consumption', icon: 'layers', permission: { page: 'reports' } },
      { href: '/consumption/reports/department', label: 'Consumption by Department', icon: 'layers', permission: { page: 'reports' } },
      { href: '/consumption/reports/location', label: 'Consumption by Work Location', icon: 'mapPin', permission: { page: 'reports' } },
      { href: '/consumption/reports/cost-centre', label: 'Cost Centre Budget vs Actual', icon: 'briefcase', permission: { page: 'reports' } },
      { href: '/consumption/reports/project-cost', label: 'Project Cost Summary', icon: 'fileText', permission: { page: 'reports' } },
      { href: '/gst-freight-reports', label: 'GST / Freight Reports', icon: 'fileText', permission: { page: 'reports' } },
      { href: '/payment-reports', label: 'Payment Aging & Outstanding', icon: 'creditCard', permission: { page: 'reports' } },
    ],
  },
  {
    key: 'admin', label: 'Administration', icon: 'settings',
    items: [
      { href: '/company-settings', label: 'Company Settings', icon: 'settings', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=financial_years', label: 'Financial Year Settings', icon: 'clipboard', permission: { page: 'settings' } },
      { href: '/admin/sequences', label: 'Document Numbering', icon: 'fileText', permission: { page: 'settings' } },
      { href: '/users', label: 'Users', icon: 'users', permission: { page: 'users' } },
      { href: '/admin/roles', label: 'Roles & Permissions', icon: 'shield', permission: { page: 'users' } },
      { href: '/approval-config', label: 'Approval Configuration', icon: 'check', permission: { page: 'settings' } },
      { href: '/notifications', label: 'Notifications', icon: 'bell', permission: { page: 'notifications' } },
      { href: '/audit-logs', label: 'Audit Logs', icon: 'shield', permission: { page: 'audit-logs' } },
      { href: '/backup-restore', label: 'Company Backup / Export', icon: 'database', permission: { page: 'settings' } },
    ],
  },
  {
    key: 'account', label: 'Account', icon: 'user',
    items: [
      { href: '/company-settings?tab=profile', label: 'My Profile', icon: 'user', permission: { page: 'dashboard' } },
      { href: '/company-settings?tab=subscription', label: 'My Subscription', icon: 'creditCard', permission: { page: 'settings' } },
      { href: '/company-settings?tab=usage', label: 'Usage & Limits', icon: 'barChart', permission: { page: 'settings' } },
      { href: '/company-support', label: 'Help & Support', icon: 'lifeBuoy', permission: { page: 'dashboard' } },
    ],
  },
];

export function flattenMenu(groups: MenuGroupDef[]): MenuItemDef[] {
  return groups.flatMap((g) => g.items);
}