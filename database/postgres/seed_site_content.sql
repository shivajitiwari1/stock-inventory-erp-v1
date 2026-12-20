-- Default public website content.
-- Idempotent: existing keys are never overwritten, so this is safe to re-run
-- after an administrator edits the landing page. Run with search_path = platform.
SET search_path TO platform;

INSERT INTO site_content ("contentKey", "contentValue") VALUES
  ('brand.name', 'Medhavya'),
  ('brand.tagline', 'Stock Inventory & Procurement ERP'),
  ('brand.email', 'support@medhavya.local'),
  ('brand.phone', ''),
  ('brand.address', 'India'),
  ('hero.headline', 'Simplify Inventory. Streamline Procurement. Control Your Business.'),
  ('hero.description', 'Manage materials, purchase orders, goods receipts, warehouses, suppliers and approvals from one secure ERP platform.'),
  ('hero.primaryCta', 'Register Your Company'),
  ('hero.secondaryCta', 'Book a Demo'),
  ('hero.tertiaryCta', 'Explore Features'),
  ('announcement.text', ''),
  ('seo.defaultTitle', 'Medhavya - Stock Inventory & Procurement ERP'),
  ('seo.defaultDescription', 'Manage materials, purchase orders, goods receipts, warehouses, suppliers and approvals from one secure ERP platform.'),
  ('legal.privacy', 'DRAFT - requires owner and legal review before public launch.

This Privacy Policy describes how Medhavya collects, uses and protects company and user information. It is a draft placeholder and must be completed and reviewed by qualified legal counsel before launch.'),
  ('legal.terms', 'DRAFT - requires owner and legal review before public launch.

These Terms of Service govern the use of the Medhavya ERP platform. This is a draft placeholder that must be completed and reviewed by qualified legal counsel before launch.'),
  ('legal.subscription', 'DRAFT - requires owner and legal review before public launch.

Subscription Terms: plans, billing periods and limits are configured by the administrator. Draft content - legal review required.'),
  ('legal.refund', 'DRAFT - requires owner and legal review before public launch.

Cancellation and Refund Policy: payments are verified manually; no online payment gateway is active. Draft content - legal review required.'),
  ('legal.retention', 'DRAFT - requires owner and legal review before public launch.

Data Retention Policy: company data is retained for six months after subscription termination, then follows the guarded deletion workflow. Draft content - legal review required.'),
  ('legal.cookie', 'DRAFT - requires owner and legal review before public launch.

Cookie Policy: the application uses strictly necessary session cookies only. Draft content - legal review required.'),
  ('faqs', '[{"q":"Is my company data isolated?","a":"Yes. Every record is scoped to your company and server-side checks reject cross-company access."},{"q":"Does the system support approvals?","a":"Yes. Maker-checker approval workflows are configurable per document type."},{"q":"Can I import my existing DMR workbook?","a":"Yes. The DMR import keeps the historical register separate from live stock."}]')
ON CONFLICT ("contentKey") DO NOTHING;