-- Labour Billing: the SINGLE canonical labour_bills / labour_bill_items schema.
-- Minimal master + workflow for labour/service bills raised by contractors.
-- Approving a bill creates an Accounts Payable entry (service billing never
-- touches material stock).
--
-- The earlier branch definition (workOrderId/remarks + items keyed by
-- labourBillId) is the base; this file adds the workflow columns
-- (payableId/approvedBy/approvedAt), GST UTGST component, bill number, supply
-- type and total. Additive and idempotent, so it upgrades existing tenants.

CREATE TABLE IF NOT EXISTS labour_bills (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "docNo" extensions.citext NOT NULL,
  "billNo" extensions.citext,
  "billDate" date NOT NULL,
  "contractorId" extensions.citext,
  "contractorName" extensions.citext,
  "projectId" extensions.citext,
  "departmentId" extensions.citext,
  "workLocationId" extensions.citext,
  "costCentreId" extensions.citext,
  "workOrderId" extensions.citext,
  "periodFrom" date,
  "periodTo" date,
  "grossAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "cgstAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "sgstAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "utgstAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "igstAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "totalAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "deductions" numeric(18,4) DEFAULT 0 NOT NULL,
  "netPayable" numeric(18,4) DEFAULT 0 NOT NULL,
  "status" extensions.citext DEFAULT 'DRAFT' NOT NULL,
  "dueDate" date,
  "paymentTermsId" extensions.citext,
  "paymentTermSnapshot" extensions.citext,
  "taxProfileId" extensions.citext,
  "taxSnapshot" extensions.citext,
  "supplyType" extensions.citext,
  "remarks" extensions.citext,
  "payableId" extensions.citext,
  "approvedBy" extensions.citext,
  "approvedAt" timestamp(0) without time zone,
  "createdBy" extensions.citext,
  "createdByName" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_labour_bills" PRIMARY KEY ("id"),
  CONSTRAINT "uq_labour_bills_doc" UNIQUE ("companyId", "docNo")
);
CREATE INDEX IF NOT EXISTS "idx_labour_bills_company" ON labour_bills ("companyId", "billDate");
CREATE INDEX IF NOT EXISTS "idx_labour_bills_project" ON labour_bills ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_labour_bills_contractor" ON labour_bills ("companyId", "contractorId");
CREATE INDEX IF NOT EXISTS "idx_labour_bills_due" ON labour_bills ("dueDate");

CREATE TABLE IF NOT EXISTS labour_bill_items (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "labourBillId" extensions.citext NOT NULL,
  "workerName" extensions.citext,
  "workDescription" extensions.citext,
  "uom" extensions.citext,
  "quantity" numeric(18,4) DEFAULT 0 NOT NULL,
  "rate" numeric(18,4) DEFAULT 0 NOT NULL,
  "amount" numeric(18,4) DEFAULT 0 NOT NULL,
  "hsn" extensions.citext,
  "taxPercent" numeric(9,4),
  "cgstAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "sgstAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "igstAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  CONSTRAINT "pk_labour_bill_items" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_labour_bill_items_bill" ON labour_bill_items ("labourBillId");

-- Upgrade tenants provisioned with the earlier branch shape.
ALTER TABLE labour_bills ADD COLUMN IF NOT EXISTS "billNo" extensions.citext;
ALTER TABLE labour_bills ADD COLUMN IF NOT EXISTS "supplyType" extensions.citext;
ALTER TABLE labour_bills ADD COLUMN IF NOT EXISTS "utgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE labour_bills ADD COLUMN IF NOT EXISTS "totalAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE labour_bills ADD COLUMN IF NOT EXISTS "payableId" extensions.citext;
ALTER TABLE labour_bills ADD COLUMN IF NOT EXISTS "approvedBy" extensions.citext;
ALTER TABLE labour_bills ADD COLUMN IF NOT EXISTS "approvedAt" timestamp(0) without time zone;
CREATE INDEX IF NOT EXISTS "idx_labour_bills_due" ON labour_bills ("dueDate");
CREATE INDEX IF NOT EXISTS "idx_labour_bills_payable" ON labour_bills ("payableId");
