/**
 * Centralized menu registry for the two authentication portals:
 *  - PLATFORM (Super Admin) portal: SaaS platform management (PART A).
 *  - COMPANY (Company Admin) portal: company operations only (PART B).
 *
 * The company menu mirrors the platform module registry (lib/modules.ts) so a
 * module has the same name and position in both places. Every menu item is
 * linked to an actual route; visibility is decided at runtime from the signed-in
 * user (role / permissions), the company subscription and company status.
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
  | 'tag' | 'mapPin';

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
/* COMPANY (Company Admin) MENU - mirrors the module registry   */
/* ========================================================== */

export const TENANT_MENU: MenuGroupDef[] = [
  {
    key: 'dashboard', label: 'Dashboard', icon: 'home',
    items: [
      { href: '/dashboard', label: 'Company Dashboard', icon: 'home', permission: { page: 'dashboard' }, exact: true, keywords: ['stock', 'valuation', 'pending', 'low stock', 'recent'] },
    ],
  },
  {
    key: 'masters', label: 'Masters', icon: 'database',
    items: [
      { href: '/products', label: 'Materials / Products', icon: 'package', permission: { page: 'products' } },
      { href: '/admin/masters?entity=categories', label: 'Material Categories', icon: 'layers', permission: { page: 'settings' } },
      { href: '/uoms', label: 'Units of Measure (UOM)', icon: 'tag', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=brands', label: 'Brands', icon: 'tag', permission: { page: 'settings' } },
      { href: '/contractors', label: 'Contractors', icon: 'users', permission: { page: 'contractors' } },
      { href: '/admin/masters?entity=bins', label: 'Bins / Locations', icon: 'mapPin', permission: { page: 'settings' } },
      { href: '/projects', label: 'Projects', icon: 'layers', permission: { page: 'settings' } },
      { href: '/departments', label: 'Departments', icon: 'building', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=cost_centres', label: 'Cost Centres', icon: 'briefcase', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=taxes', label: 'Tax Configuration', icon: 'fileText', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=payment-terms', label: 'Payment Terms', icon: 'creditCard', permission: { page: 'settings' } },
    ],
  },
  {
    key: 'users', label: 'Users', icon: 'users',
    items: [
      { href: '/users', label: 'Users', icon: 'users', permission: { page: 'users' } },
      { href: '/admin/roles', label: 'Roles & Permissions', icon: 'shield', permission: { page: 'users' } },
    ],
  },
  {
    key: 'backup', label: 'Backup', icon: 'database',
    items: [
      { href: '/backup-restore', label: 'Company Backup / Export', icon: 'database', permission: { page: 'settings' } },
    ],
  },
  {
    key: 'support', label: 'Support', icon: 'lifeBuoy',
    items: [
      { href: '/company-support', label: 'Help & Support', icon: 'lifeBuoy', permission: { page: 'dashboard' } },
    ],
  },
  {
    key: 'notifications', label: 'Notifications', icon: 'alert',
    items: [
      { href: '/notifications', label: 'Notifications', icon: 'alert', permission: { page: 'dashboard' } },
    ],
  },
  {
    key: 'approvals', label: 'Approvals', icon: 'check',
    items: [
      { href: '/approvals', label: 'Pending Approvals', icon: 'check', permission: { page: 'approvals' }, keywords: ['inbox'] },
      { href: '/pending-approvals', label: 'My Requests', icon: 'clipboard', permission: { page: 'approvals' }, keywords: ['submitted'] },
      { href: '/approval-history', label: 'Approval History', icon: 'fileText', permission: { page: 'approvals' } },
    ],
  },
  {
    key: 'warehouses', label: 'Warehouses', icon: 'warehouse',
    items: [
      { href: '/warehouses', label: 'Warehouses', icon: 'warehouse', permission: { page: 'warehouses' } },
    ],
  },
  {
    key: 'inventory', label: 'Inventory', icon: 'package',
    items: [
      { href: '/inventory', label: 'Current Stock', icon: 'package', permission: { page: 'inventory' } },
      { href: '/stock-ledger', label: 'Stock Ledger', icon: 'book', permission: { page: 'stock-management' } },
      { href: '/reservations', label: 'Stock Reservations', icon: 'clipboard', permission: { page: 'stock-issues' } },
      { href: '/scrap-management', label: 'Damaged / Rejected / Scrap', icon: 'alert', permission: { page: 'stock-management' } },
    ],
  },
  {
    key: 'suppliers', label: 'Suppliers', icon: 'users',
    items: [
      { href: '/suppliers', label: 'Suppliers', icon: 'users', permission: { page: 'suppliers' } },
    ],
  },
  {
    key: 'mreq', label: 'MREQ', icon: 'fileText',
    items: [
      { href: '/mreq', label: 'Material Requisition (MREQ)', icon: 'fileText', permission: { page: 'mreq' } },
    ],
  },
  {
    key: 'pr', label: 'PR', icon: 'fileText',
    items: [
      { href: '/pr', label: 'Purchase Requisition (PR)', icon: 'fileText', permission: { page: 'pr' } },
    ],
  },
  {
    key: 'rfq', label: 'RFQ', icon: 'layers',
    items: [
      { href: '/rfq', label: 'Request for Quotation (RFQ)', icon: 'fileText', permission: { page: 'rfq' } },
      { href: '/quotations', label: 'Supplier Quotations', icon: 'fileText', permission: { page: 'rfq' } },
      { href: '/quotation-comparison', label: 'Quotation Comparison', icon: 'layers', permission: { page: 'rfq' } },
    ],
  },
  {
    key: 'po', label: 'PO', icon: 'briefcase',
    items: [
      { href: '/po', label: 'Purchase Orders (PO)', icon: 'fileText', permission: { page: 'po' } },
    ],
  },
  {
    key: 'grn', label: 'GRN', icon: 'package',
    items: [
      { href: '/grn', label: 'Goods Receipt Note (GRN)', icon: 'package', permission: { page: 'grn' } },
      { href: '/upload-receipt', label: 'Uploaded Documents', icon: 'upload', permission: { page: 'grn' }, keywords: ['receipt', 'camera'] },
    ],
  },
  {
    key: 'mrn', label: 'MRN', icon: 'fileText',
    items: [
      { href: '/mrn', label: 'Material Received Note (MRN)', icon: 'fileText', permission: { page: 'grn' } },
    ],
  },
  {
    key: 'gate-entry', label: 'Gate Entry', icon: 'truck',
    items: [
      { href: '/gate-entry', label: 'Gate Entry', icon: 'truck', permission: { page: 'gate-entry' } },
    ],
  },
  {
    key: 'quality', label: 'Quality', icon: 'check',
    items: [
      { href: '/quality-inspection', label: 'Quality Inspection', icon: 'check', permission: { page: 'grn' } },
    ],
  },
  {
    key: 'mis', label: 'MIS', icon: 'repeat',
    items: [
      { href: '/stock-issues', label: 'Material Issue Slip (MIS)', icon: 'fileText', permission: { page: 'stock-issues' } },
      { href: '/consumption', label: 'Material Consumption', icon: 'barChart', permission: { page: 'stock-issues' } },
    ],
  },
  {
    key: 'mrtn', label: 'MRTN', icon: 'repeat',
    items: [
      { href: '/material-return', label: 'Material Return Note', icon: 'repeat', permission: { page: 'stock-issues' } },
    ],
  },
  {
    key: 'transfers', label: 'Transfers', icon: 'repeat',
    items: [
      { href: '/stock-transfers', label: 'Stock Transfers', icon: 'repeat', permission: { page: 'stock-transfers' } },
    ],
  },
  {
    key: 'adjustments', label: 'Adjustments', icon: 'settings',
    items: [
      { href: '/stock-adjustment', label: 'Stock Adjustment', icon: 'settings', permission: { page: 'stock-management' } },
    ],
  },
  {
    key: 'counts', label: 'Counts', icon: 'search',
    items: [
      { href: '/physical-verification', label: 'Physical Stock Verification', icon: 'search', permission: { page: 'stock-management' } },
    ],
  },
  {
    key: 'purchase-returns', label: 'Purchase Returns', icon: 'repeat',
    items: [
      { href: '/purchase-return', label: 'Purchase Return', icon: 'repeat', permission: { page: 'po' } },
    ],
  },
  {
    key: 'invoices', label: 'Invoices', icon: 'creditCard',
    items: [
      { href: '/supplier-invoices', label: 'Supplier Invoices', icon: 'fileText', permission: { page: 'po' } },
    ],
  },
  {
    key: 'dmr', label: 'DMR', icon: 'book',
    items: [
      { href: '/dmr/dashboard', label: 'DMR Dashboard', icon: 'barChart', permission: { page: 'dmr' } },
      { href: '/dmr', label: 'Daily Material Register', icon: 'book', permission: { page: 'dmr' } },
      { href: '/dmr/import', label: 'Import DMR', icon: 'upload', permission: { page: 'dmr' } },
      { href: '/dmr/import-history', label: 'Import History', icon: 'database', permission: { page: 'dmr' } },
      { href: '/dmr/reconciliation', label: 'Reconciliation', icon: 'check', permission: { page: 'dmr' } },
      { href: '/dmr/exceptions', label: 'Exceptions', icon: 'alert', permission: { page: 'dmr' } },
      { href: '/dmr/mapping', label: 'MRN / GRN Mapping', icon: 'layers', permission: { page: 'dmr' } },
      { href: '/dmr/reports', label: 'DMR Reports', icon: 'fileText', permission: { page: 'dmr' } },
    ],
  },
  {
    key: 'reports', label: 'Reports', icon: 'barChart',
    items: [
      { href: '/reports', label: 'Inventory Reports', icon: 'barChart', permission: { page: 'reports' } },
      { href: '/purchase-reports', label: 'Procurement / PO Reports', icon: 'briefcase', permission: { page: 'reports' } },
      { href: '/stock-valuation', label: 'Stock Ageing & Valuation', icon: 'tag', permission: { page: 'reports' } },
      { href: '/supplier-reports', label: 'Supplier Performance', icon: 'users', permission: { page: 'reports' } },
      { href: '/project-consumption', label: 'Project Consumption', icon: 'layers', permission: { page: 'reports' } },
      { href: '/gst-freight-reports', label: 'GST / Freight Reports', icon: 'fileText', permission: { page: 'reports' } },
    ],
  },
  {
    key: 'ocr', label: 'OCR', icon: 'search',
    items: [
      { href: '/ocr', label: 'OCR Processing', icon: 'search', permission: { page: 'ocr' }, keywords: ['scan'] },
    ],
  },
  {
    key: 'admin', label: 'Administration', icon: 'settings',
    items: [
      { href: '/approval-config', label: 'Approval Configuration', icon: 'check', permission: { page: 'settings' } },
      { href: '/admin/sequences', label: 'Document Numbering', icon: 'fileText', permission: { page: 'settings' } },
      { href: '/company-settings', label: 'Company Settings', icon: 'settings', permission: { page: 'settings' } },
      { href: '/admin/masters?entity=financial_years', label: 'Financial Year Settings', icon: 'clipboard', permission: { page: 'settings' } },
      { href: '/audit-logs', label: 'Audit Logs', icon: 'shield', permission: { page: 'audit-logs' } },
    ],
  },
  {
    key: 'account', label: 'Account', icon: 'user',
    items: [
      { href: '/company-settings?tab=subscription', label: 'My Subscription', icon: 'creditCard', permission: { page: 'settings' } },
      { href: '/company-settings?tab=usage', label: 'Usage & Limits', icon: 'barChart', permission: { page: 'settings' } },
      { href: '/company-settings?tab=profile', label: 'My Profile', icon: 'user', permission: { page: 'dashboard' } },
    ],
  },
];

export function flattenMenu(groups: MenuGroupDef[]): MenuItemDef[] {
  return groups.flatMap((g) => g.items);
}
