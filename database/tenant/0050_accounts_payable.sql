-- Accounts Payable: bills with approval and payment tracking kept separate.
-- Additive only.

CREATE TABLE IF NOT EXISTS payables (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "sourceType" extensions.citext DEFAULT 'MANUAL' NOT NULL,
  "sourceId" extensions.citext,
  "sourceNo" extensions.citext,
  "partyType" extensions.citext DEFAULT 'SUPPLIER',
  "partyId" extensions.citext,
  "partyName" extensions.citext NOT NULL,
  "projectId" extensions.citext,
  "departmentId" extensions.citext,
  "billDate" date NOT NULL,
  "billAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "retentionAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "advanceRecovery" numeric(18,4) DEFAULT 0 NOT NULL,
  "deductions" numeric(18,4) DEFAULT 0 NOT NULL,
  "approvedAmount" numeric(18,4),
  "netPayable" numeric(18,4) DEFAULT 0 NOT NULL,
  "paidAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "dueDate" date,
  "scheduledDate" date,
  "paymentTermId" extensions.citext,
  "paymentTermSnapshot" extensions.citext,
  "approvalStatus" extensions.citext DEFAULT 'PENDING' NOT NULL,
  "holdFlag" smallint DEFAULT 0 NOT NULL,
  "cancelledFlag" smallint DEFAULT 0 NOT NULL,
  "notes" extensions.citext,
  "createdBy" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_payables" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "uq_payables_company_source" ON payables ("companyId", "sourceType", "sourceId") WHERE "sourceId" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_payables_company" ON payables ("companyId");
CREATE INDEX IF NOT EXISTS "idx_payables_due" ON payables ("dueDate");
CREATE INDEX IF NOT EXISTS "idx_payables_party" ON payables ("partyId");

CREATE TABLE IF NOT EXISTS payable_payments (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "payableId" extensions.citext NOT NULL,
  "amount" numeric(18,4) NOT NULL,
  "mode" extensions.citext DEFAULT 'BANK',
  "reference" extensions.citext,
  "paidOn" date NOT NULL,
  "notes" extensions.citext,
  "createdBy" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_payable_payments" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_payable_payments_payable" ON payable_payments ("payableId");
CREATE INDEX IF NOT EXISTS "idx_payable_payments_company" ON payable_payments ("companyId");
