-- Project management + additional-project subscriptions (additive, non-destructive).

-- Project master extensions (existing rows are preserved).
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "projectType" extensions.citext;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "managerName" extensions.citext;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "startDate" date;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "endDate" date;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "isDefault" smallint DEFAULT 0 NOT NULL;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "suspendedAt" timestamp(0) without time zone;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS "archivedAt" timestamp(0) without time zone;

-- Warehouse -> project association (a warehouse may be project-specific or shared).
ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "shared" smallint DEFAULT 0 NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_warehouses_project" ON warehouses ("projectId");

-- Additional project requests: commercial + provisioning lifecycle.
CREATE TABLE IF NOT EXISTS project_requests (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "referenceNo" extensions.citext NOT NULL,
  "projectName" extensions.citext NOT NULL,
  "projectCode" extensions.citext,
  "projectType" extensions.citext,
  "location" extensions.citext,
  "address" extensions.citext,
  "expectedStart" date,
  "expectedEnd" date,
  "managerName" extensions.citext,
  "requiredWarehouses" integer DEFAULT 1 NOT NULL,
  "reason" extensions.citext NOT NULL,
  "remarks" extensions.citext,
  "status" extensions.citext DEFAULT 'REQUESTED' NOT NULL,
  "billingCycle" extensions.citext,
  "currency" extensions.citext DEFAULT 'INR' NOT NULL,
  "baseAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "discountAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxPercent" numeric(10,4) DEFAULT 0 NOT NULL,
  "taxAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "totalPayable" numeric(18,4) DEFAULT 0 NOT NULL,
  "quotationNotes" extensions.citext,
  "validUntil" date,
  "customerAcceptedAt" timestamp(0) without time zone,
  "paymentStatus" extensions.citext DEFAULT 'PENDING' NOT NULL,
  "paymentReference" extensions.citext,
  "paymentVerifiedBy" extensions.citext,
  "paymentVerifiedAt" timestamp(0) without time zone,
  "approvedBy" extensions.citext,
  "approvedAt" timestamp(0) without time zone,
  "rejectedBy" extensions.citext,
  "rejectedAt" timestamp(0) without time zone,
  "rejectionReason" extensions.citext,
  "createdProjectId" extensions.citext,
  "subscriptionStart" date,
  "subscriptionEnd" date,
  "requestedBy" extensions.citext,
  "requestedByName" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_project_requests" PRIMARY KEY ("id"),
  CONSTRAINT "uq_project_requests_ref" UNIQUE ("companyId", "referenceNo")
);
CREATE INDEX IF NOT EXISTS "idx_project_requests_company" ON project_requests ("companyId", "status");
CREATE INDEX IF NOT EXISTS "idx_project_requests_payment" ON project_requests ("paymentStatus");

-- Billing record per additional project request (immutable snapshot of the agreed price).
CREATE TABLE IF NOT EXISTS project_billing (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "requestId" extensions.citext NOT NULL,
  "projectId" extensions.citext,
  "projectName" extensions.citext NOT NULL,
  "billingPeriod" extensions.citext,
  "currency" extensions.citext DEFAULT 'INR' NOT NULL,
  "baseCharge" numeric(18,4) DEFAULT 0 NOT NULL,
  "discountAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxPercent" numeric(10,4) DEFAULT 0 NOT NULL,
  "taxAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "totalPayable" numeric(18,4) DEFAULT 0 NOT NULL,
  "paymentStatus" extensions.citext DEFAULT 'PENDING' NOT NULL,
  "paymentReference" extensions.citext,
  "paymentVerifiedBy" extensions.citext,
  "paymentVerifiedAt" timestamp(0) without time zone,
  "subscriptionStart" date,
  "subscriptionEnd" date,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_project_billing" PRIMARY KEY ("id"),
  CONSTRAINT "uq_project_billing_request" UNIQUE ("requestId")
);

CREATE OR REPLACE FUNCTION "trg_project_requests_updatedAt_upd"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW."updatedAt" := (now() at time zone 'utc'); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS "trg_project_requests_updatedAt_upd" ON project_requests;
CREATE TRIGGER "trg_project_requests_updatedAt_upd" BEFORE UPDATE ON project_requests FOR EACH ROW EXECUTE FUNCTION "trg_project_requests_updatedAt_upd"();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON project_requests TO erp_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON project_billing TO erp_runtime;
  END IF;
END $$;
