-- Migration 0021: public SaaS website - editable content, subscription plans,
-- company registration requests, demo/contact enquiries, password resets and
-- email verification tokens.

CREATE TABLE IF NOT EXISTS site_content (
  contentKey   VARCHAR(100) NOT NULL PRIMARY KEY,
  contentValue LONGTEXT NULL,
  updatedBy    VARCHAR(64) NULL,
  updatedAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS site_plans (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  planKey       VARCHAR(30) NOT NULL,
  name          VARCHAR(100) NOT NULL,
  tagline       VARCHAR(200) NULL,
  monthlyPrice  DECIMAL(18,2) NOT NULL DEFAULT 0,
  annualPrice   DECIMAL(18,2) NOT NULL DEFAULT 0,
  currency      VARCHAR(10) NOT NULL DEFAULT 'INR',
  gstPercent    DECIMAL(5,2) NOT NULL DEFAULT 18,
  userLimit     INT NULL,
  warehouseLimit INT NULL,
  storageLimitMb INT NULL,
  ocrPageLimit  INT NULL,
  modulesJson   TEXT NULL,
  featuresJson  TEXT NULL,
  trialDays     INT NOT NULL DEFAULT 14,
  isCustom      TINYINT(1) NOT NULL DEFAULT 0,
  isActive      TINYINT(1) NOT NULL DEFAULT 1,
  sortOrder     INT NOT NULL DEFAULT 0,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_plan_key (planKey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS registrations (
  id                VARCHAR(64) NOT NULL PRIMARY KEY,
  companyName       VARCHAR(255) NOT NULL,
  companyType       VARCHAR(100) NULL,
  industry          VARCHAR(100) NULL,
  gstin             VARCHAR(20) NULL,
  country           VARCHAR(100) NULL DEFAULT 'India',
  address           TEXT NULL,
  adminName         VARCHAR(255) NOT NULL,
  email             VARCHAR(255) NOT NULL,
  mobile            VARCHAR(30) NULL,
  planKey           VARCHAR(30) NULL,
  passwordHash      VARCHAR(255) NOT NULL,
  status            VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  companyId         VARCHAR(64) NULL,
  verificationToken CHAR(64) NULL,
  verifiedAt        DATETIME NULL,
  reviewedBy        VARCHAR(64) NULL,
  reviewedAt        DATETIME NULL,
  notes             VARCHAR(500) NULL,
  createdAt         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_reg_status (status),
  KEY idx_reg_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS demo_requests (
  id        VARCHAR(64) NOT NULL PRIMARY KEY,
  name      VARCHAR(150) NOT NULL,
  company   VARCHAR(200) NULL,
  email     VARCHAR(255) NOT NULL,
  mobile    VARCHAR(30) NULL,
  message   TEXT NULL,
  status    VARCHAR(20) NOT NULL DEFAULT 'NEW',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contact_messages (
  id        VARCHAR(64) NOT NULL PRIMARY KEY,
  name      VARCHAR(150) NOT NULL,
  email     VARCHAR(255) NOT NULL,
  subject   VARCHAR(200) NULL,
  message   TEXT NULL,
  status    VARCHAR(20) NOT NULL DEFAULT 'NEW',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_resets (
  id        VARCHAR(64) NOT NULL PRIMARY KEY,
  userId    VARCHAR(64) NOT NULL,
  tokenHash CHAR(64) NOT NULL,
  expiresAt DATETIME NOT NULL,
  usedAt    DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reset_token (tokenHash),
  KEY idx_reset_user (userId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_verifications (
  id        VARCHAR(64) NOT NULL PRIMARY KEY,
  userId    VARCHAR(64) NOT NULL,
  tokenHash CHAR(64) NOT NULL,
  expiresAt DATETIME NOT NULL,
  usedAt    DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_verify_token (tokenHash),
  KEY idx_verify_user (userId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default editable content (structured text/JSON only - never executable HTML).
INSERT IGNORE INTO site_content (contentKey, contentValue) VALUES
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
  ('legal.privacy', 'DRAFT - requires owner and legal review before public launch.\n\nThis Privacy Policy describes how Medhavya collects, uses and protects company and user information. It is a draft placeholder and must be completed and reviewed by qualified legal counsel before launch.'),
  ('legal.terms', 'DRAFT - requires owner and legal review before public launch.\n\nThese Terms of Service govern the use of the Medhavya ERP platform. This is a draft placeholder that must be completed and reviewed by qualified legal counsel before launch.'),
  ('legal.subscription', 'DRAFT - requires owner and legal review before public launch.\n\nSubscription Terms: plans, billing periods and limits are configured by the administrator. Draft content - legal review required.'),
  ('legal.refund', 'DRAFT - requires owner and legal review before public launch.\n\nCancellation and Refund Policy: payments are verified manually; no online payment gateway is active. Draft content - legal review required.'),
  ('legal.retention', 'DRAFT - requires owner and legal review before public launch.\n\nData Retention Policy: company data is retained for six months after subscription termination, then follows the guarded deletion workflow. Draft content - legal review required.'),
  ('legal.cookie', 'DRAFT - requires owner and legal review before public launch.\n\nCookie Policy: the application uses strictly necessary session cookies only. Draft content - legal review required.'),
  ('faqs', '[{"q":"Is my company data isolated?","a":"Yes. Every record is scoped to your company and server-side checks reject cross-company access."},{"q":"Does the system support approvals?","a":"Yes. Maker-checker approval workflows are configurable per document type."},{"q":"Can I import my existing DMR workbook?","a":"Yes. The DMR import keeps the historical register separate from live stock."}]');

INSERT IGNORE INTO site_plans (id, planKey, name, tagline, monthlyPrice, annualPrice, currency, gstPercent, userLimit, warehouseLimit, storageLimitMb, ocrPageLimit, modulesJson, featuresJson, trialDays, isCustom, isActive, sortOrder) VALUES
  ('plan_basic', 'BASIC', 'Basic', 'Core inventory and procurement for small teams', 0, 0, 'INR', 18, 10, 2, 2048, 100,
   '["dashboard","inventory","masters","suppliers","warehouses","po","grn","mrn","dmr","approvals","reports","support"]',
   '["Inventory management","Purchase orders and goods receipts","MRN and DMR register","Maker-checker approvals","Basic reports","Email support"]',
   14, 0, 1, 1),
  ('plan_professional', 'PROFESSIONAL', 'Professional', 'Full material, warehouse and quality control', 0, 0, 'INR', 18, 50, 10, 10240, 1000,
   '["dashboard","inventory","masters","suppliers","warehouses","mreq","pr","rfq","po","grn","mrn","gate-entry","quality","mis","mrtn","transfers","purchase-returns","counts","adjustments","invoices","dmr","ocr","approvals","reports","notifications","users","backup","support"]',
   '["Everything in Basic","RFQ and quotation comparison","Quality inspection","Stock transfers and adjustments","OCR document processing","Supplier invoices with 3-way matching","User and role management"]',
   14, 0, 1, 2),
  ('plan_enterprise', 'ENTERPRISE', 'Enterprise', 'Custom limits, modules and support', 0, 0, 'INR', 18, NULL, NULL, NULL, NULL,
   '[]',
   '["Everything in Professional","Custom user and warehouse limits","Custom OCR and storage limits","Priority support","Onboarding assistance"]',
   30, 1, 1, 3);
