/**
 * One-off generator: creates the static Super Admin portal pages under
 * app/superadmin/ from a compact spec (route -> SQL + columns).
 * Custom aggregate pages are hand-written (overview, revenue-reports,
 * platform health/databases/backup).
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');

function buildPage(entry) {
  const { title, query, columns, dynamic } = entry;
  const rowsLine = dynamic
    ? `  const rows = await d1Query<Record<string, unknown>>('${query}', [id]);`
    : `  const rows = await d1Query<Record<string, unknown>>('${query}');`;
  const signature = dynamic
    ? `export default async function Page(params: { params: Promise<{ id: string }> }) {\n  const { id } = await params;\n`
    : 'export default async function Page() {\n';
  return (
    `import { d1Query } from '@/lib/d1';\n` +
    `import DataTable from '@/components/DataTable';\n` +
    `import type { Metadata } from 'next';\n\n` +
    `export const metadata: Metadata = { title: '${title} | Super Admin' };\n\n` +
    `${signature}` +
    `${rowsLine}\n` +
    `  return (\n` +
    `    <div className="p-6">\n` +
    `      <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">${title}</h1>\n` +
    `      <div className="mt-4"><DataTable columns={${JSON.stringify(columns)}} rows={rows} /></div>\n` +
    `    </div>\n` +
    `  );\n` +
    `}\n`
  );
}

const spec = [
  { route: 'companies', title: 'All Companies', query: "SELECT id, code, name, status, plan FROM companies ORDER BY createdAt", columns: ['id', 'code', 'name', 'status', 'plan'] },
  { route: 'companies/active', title: 'Active Companies', query: "SELECT id, code, name, status, plan FROM companies WHERE status = 'ACTIVE' ORDER BY name", columns: ['id', 'code', 'name', 'status', 'plan'] },
  { route: 'companies/suspended', title: 'Suspended Companies', query: "SELECT id, code, name, status, plan FROM companies WHERE status = 'SUSPENDED' ORDER BY name", columns: ['id', 'code', 'name', 'status', 'plan'] },
  { route: 'companies/archived', title: 'Archived Companies', query: "SELECT id, code, name, status, plan FROM companies WHERE status = 'ARCHIVED' ORDER BY name", columns: ['id', 'code', 'name', 'status', 'plan'] },
  { route: 'registrations', title: 'Registration Requests', query: "SELECT id, companyName, planKey, status, email FROM registrations ORDER BY createdAt", columns: ['id', 'companyName', 'planKey', 'status', 'email'] },
  { route: 'plans', title: 'Subscription Plans', query: "SELECT id, name, planKey, monthlyPrice, annualPrice, isActive FROM site_plans ORDER BY sortOrder", columns: ['id', 'name', 'planKey', 'monthlyPrice', 'annualPrice', 'isActive'] },
  { route: 'subscriptions', title: 'Company Subscriptions', query: "SELECT id, companyId, plan, status, pricePerMonth FROM subscriptions ORDER BY createdAt", columns: ['id', 'companyId', 'plan', 'status', 'pricePerMonth'] },
  { route: 'pricing', title: 'Pricing Configuration', query: "SELECT id, name, monthlyPrice, annualPrice, currency FROM site_plans ORDER BY sortOrder", columns: ['id', 'name', 'monthlyPrice', 'annualPrice', 'currency'] },
  { route: 'modules', title: 'Module Management', query: "SELECT companyId, moduleKey, enabled FROM company_modules ORDER BY companyId, moduleKey", columns: ['companyId', 'moduleKey', 'enabled'] },
  { route: 'payments', title: 'Payments', query: "SELECT id, invoiceNo, amount, currency, status, method FROM payments ORDER BY createdAt", columns: ['id', 'invoiceNo', 'amount', 'currency', 'status', 'method'] },
  { route: 'invoices', title: 'Subscription Invoices', query: "SELECT id, invoiceNo, amount, status FROM payments ORDER BY createdAt", columns: ['id', 'invoiceNo', 'amount', 'status'] },
  { route: 'verify', title: 'Manual Payment Verification', query: "SELECT id, invoiceNo, amount, status FROM payments WHERE status = 'PENDING' ORDER BY createdAt", columns: ['id', 'invoiceNo', 'amount', 'status'] },
  { route: 'support', title: 'Support Tickets', query: "SELECT id, subject, priority, status FROM support_tickets ORDER BY createdAt", columns: ['id', 'subject', 'priority', 'status'] },
  { route: 'demo-requests', title: 'Demo Requests', query: "SELECT id, name, email, status FROM demo_requests ORDER BY createdAt", columns: ['id', 'name', 'email', 'status'] },
  { route: 'contact', title: 'Customer Enquiries', query: "SELECT id, name, email, subject, status FROM contact_messages ORDER BY createdAt", columns: ['id', 'name', 'email', 'subject', 'status'] },
  { route: 'announcements', title: 'Announcements', query: "SELECT contentKey, contentValue FROM site_content WHERE contentKey LIKE 'announcement.%' ORDER BY contentKey", columns: ['contentKey', 'contentValue'] },
  { route: 'website', title: 'Landing Page Content', query: "SELECT contentKey, contentValue FROM site_content ORDER BY contentKey", columns: ['contentKey', 'contentValue'] },
  { route: 'branding', title: 'Branding', query: "SELECT contentKey, contentValue FROM site_content WHERE contentKey LIKE 'brand.%' ORDER BY contentKey", columns: ['contentKey', 'contentValue'] },
  { route: 'faqs', title: 'FAQs', query: "SELECT contentKey, contentValue FROM site_content WHERE contentKey LIKE 'faq.%' ORDER BY contentKey", columns: ['contentKey', 'contentValue'] },
  { route: 'seo', title: 'SEO Settings', query: "SELECT contentKey, contentValue FROM site_content WHERE contentKey LIKE 'seo.%' ORDER BY contentKey", columns: ['contentKey', 'contentValue'] },
  { route: 'migrations', title: 'Database Migration Status', query: "SELECT id, appliedAt FROM schema_migrations ORDER BY id", columns: ['id', 'appliedAt'] },
  { route: 'audit', title: 'Security and Audit Logs', query: "SELECT id, action, entityType, userName, timestamp FROM audit_logs ORDER BY timestamp DESC LIMIT 200", columns: ['id', 'action', 'entityType', 'userName', 'timestamp'] },
  { route: 'admins', title: 'Platform Administrators', query: "SELECT id, name, email, role FROM users WHERE role = 'ADMIN' ORDER BY name", columns: ['id', 'name', 'email', 'role'] },
  { route: 'settings', title: 'Platform Settings', query: "SELECT settingKey, settingValue FROM app_settings ORDER BY settingKey", columns: ['settingKey', 'settingValue'] },
  { route: 'companies/[id]', title: 'Company Profile', query: "SELECT id, code, name, status, plan FROM companies WHERE id = ?", columns: ['id', 'code', 'name', 'status', 'plan'], dynamic: true },
  { route: 'companies/[id]/subscription', title: 'Subscription Details', query: "SELECT id, plan, status, pricePerMonth FROM subscriptions WHERE companyId = ? ORDER BY createdAt", columns: ['id', 'plan', 'status', 'pricePerMonth'], dynamic: true },
  { route: 'companies/[id]/modules', title: 'Enabled Modules', query: "SELECT moduleKey, enabled FROM company_modules WHERE companyId = ?", columns: ['moduleKey', 'enabled'], dynamic: true },
  { route: 'companies/[id]/limits', title: 'User and Storage Limits', query: "SELECT s.plan, s.maxUsers, s.pricePerMonth, o.monthlyPageLimit, o.storageQuotaMb FROM subscriptions s LEFT JOIN ocr_settings o ON o.companyId = s.companyId WHERE s.companyId = ? ORDER BY s.createdAt", columns: ['plan', 'maxUsers', 'pricePerMonth', 'monthlyPageLimit', 'storageQuotaMb'], dynamic: true },
  { route: 'companies/[id]/ocr', title: 'OCR Usage and Limits', query: "SELECT usageDate, pages FROM ocr_usage WHERE companyId = ? ORDER BY usageDate", columns: ['usageDate', 'pages'], dynamic: true },
  { route: 'companies/[id]/admin-password', title: 'Company Administrator Password Reset', query: "SELECT id, name, email FROM users WHERE companyId = ? ORDER BY name", columns: ['id', 'name', 'email'], dynamic: true },
  { route: 'companies/[id]/status', title: 'Company Status', query: "SELECT id, code, name, status, plan FROM companies WHERE id = ?", columns: ['id', 'code', 'name', 'status', 'plan'], dynamic: true },
  { route: 'companies/[id]/database', title: 'Company Database Status', query: "SELECT COUNT(*) AS tables_count FROM information_schema.tables WHERE table_schema = 'stock_inventory_erp'", columns: ['tables_count'], dynamic: true },
];

for (const entry of spec) {
  const file = path.join(ROOT, 'app', 'superadmin', ...entry.route.split('/'), 'page.tsx');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buildPage(entry));
  console.log('wrote', file);
}
