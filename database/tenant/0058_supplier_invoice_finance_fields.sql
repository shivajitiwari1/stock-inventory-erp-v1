-- 0058_supplier_invoice_finance_fields.sql
-- Agent 1 (Procurement/Finance): finance/billing hardening
-- Adds classification + GST/payment-term snapshot fields for supplier invoices,
-- GST component columns for supplier invoice lines, and Labour Billing tables.
-- Additive/idempotent.

ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "paymentTermsId" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "paymentTermSnapshot" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "taxProfileId" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "taxSnapshot" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "supplierGstin" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "companyGstin" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "placeOfSupplyState" extensions.citext;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "cgstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "sgstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL;
ALTER TABLE "supplier_invoices" ADD COLUMN IF NOT EXISTS "igstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_supplier_invoices_project" ON "supplier_invoices" ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_supplier_invoices_department" ON "supplier_invoices" ("companyId", "departmentId");

ALTER TABLE "supplier_invoice_items" ADD COLUMN IF NOT EXISTS "hsn" extensions.citext;
ALTER TABLE "supplier_invoice_items" ADD COLUMN IF NOT EXISTS "cgstPercent" numeric(9,4);
ALTER TABLE "supplier_invoice_items" ADD COLUMN IF NOT EXISTS "sgstPercent" numeric(9,4);
ALTER TABLE "supplier_invoice_items" ADD COLUMN IF NOT EXISTS "igstPercent" numeric(9,4);
ALTER TABLE "supplier_invoice_items" ADD COLUMN IF NOT EXISTS "cgstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL;
ALTER TABLE "supplier_invoice_items" ADD COLUMN IF NOT EXISTS "sgstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL;
ALTER TABLE "supplier_invoice_items" ADD COLUMN IF NOT EXISTS "igstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL;
ALTER TABLE "supplier_invoice_items" ADD COLUMN IF NOT EXISTS "taxSnapshot" extensions.citext;

-- Labour billing (separate from contractor RA bills / work orders; used for labour contractor wage bills)
CREATE TABLE IF NOT EXISTS "labour_bills" (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "docNo" extensions.citext NOT NULL,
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
  "grossAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "taxAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "cgstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "sgstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "igstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "deductions" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "netPayable" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "status" extensions.citext DEFAULT 'DRAFT' NOT NULL,
  "dueDate" date,
  "paymentTermsId" extensions.citext,
  "paymentTermSnapshot" extensions.citext,
  "taxProfileId" extensions.citext,
  "taxSnapshot" extensions.citext,
  "remarks" extensions.citext,
  "createdBy" extensions.citext,
  "createdByName" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_labour_bills" PRIMARY KEY ("id"),
  CONSTRAINT "uq_labour_bills_doc" UNIQUE ("companyId", "docNo")
);
CREATE INDEX IF NOT EXISTS "idx_labour_bills_company" ON "labour_bills" ("companyId", "billDate");
CREATE INDEX IF NOT EXISTS "idx_labour_bills_project" ON "labour_bills" ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_labour_bills_contractor" ON "labour_bills" ("companyId", "contractorId");

CREATE TABLE IF NOT EXISTS "labour_bill_items" (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "labourBillId" extensions.citext NOT NULL,
  "workerName" extensions.citext,
  "workDescription" extensions.citext,
  "uom" extensions.citext,
  "quantity" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "rate" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "amount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "hsn" extensions.citext,
  "taxPercent" numeric(9,4),
  "cgstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "sgstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  "igstAmount" numeric(18,4) DEFAULT 0.0000 NOT NULL,
  CONSTRAINT "pk_labour_bill_items" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_labour_bill_items_bill" ON "labour_bill_items" ("labourBillId");
