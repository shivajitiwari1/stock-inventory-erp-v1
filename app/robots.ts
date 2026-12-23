import type { MetadataRoute } from 'next';

const BASE = process.env.APP_URL ?? 'http://localhost:3000';

/** Administrative, authenticated and tenant-private areas are never indexed. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/', '/admin/', '/dashboard', '/login', '/superadmin', '/super-admin', '/change-password',
          '/products', '/inventory', '/warehouses', '/suppliers', '/contractors',
          '/stock-management', '/stock-issues', '/stock-transfers', '/supply-receipts',
          '/users', '/notifications', '/audit-logs', '/reports', '/alerts', '/dmr',
          '/mreq', '/pr', '/po', '/grn', '/gate-entry', '/approvals', '/rfq', '/quotations',
          '/quotation-comparison', '/purchase-return', '/supplier-invoices', '/reservations',
          '/material-return', '/consumption', '/mrn', '', '/quality-inspection',
          '/stock-adjustment', '/physical-verification', '/scrap-management', '/stock-ledger',
          '/pending-approvals', '/approval-history', '/approval-config', '/company-settings',
          '/backup-restore', '/health', '/uoms', '/projects', '/departments', '/companies',
          '/ocr', '/consumption', '/stock-valuation', '/purchase-reports', '/dmr-reports',
          '/project-consumption', '/contractor-consumption', '/supplier-reports', '/gst-freight-reports',
          '/forgot-password', '/reset-password',
        ],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  };
}
