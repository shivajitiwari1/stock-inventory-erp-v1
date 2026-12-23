-- Contractor Work Orders, BOQ items, work measurements and RA bills.
-- Service billing is separate from material stock posting: approving a bill
-- creates an Accounts Payable entry, never a stock movement.
-- Additive only.

CREATE TABLE IF NOT EXISTS work_orders (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "woNo" extensions.citext NOT NULL,
  "woDate" date NOT NULL,
  "contractorId" extensions.citext,
  "contractorName" extensions.citext NOT NULL,
  "projectId" extensions.citext,
  "departmentId" extensions.citext,
  "workLocationId" extensions.citext,
  "costCentreId" extensions.citext,
  "description" extensions.citext,
  "validFrom" date,
  "validTo" date,
  "taxProfileId" extensions.citext,
  "paymentTermsId" extensions.citext,
  "retentionPercent" numeric(8,4) DEFAULT 0 NOT NULL,
  "advancePercent" numeric(8,4) DEFAULT 0 NOT NULL,
  "boqTotal" numeric(18,4) DEFAULT 0 NOT NULL,
  "status" extensions.citext DEFAULT 'DRAFT' NOT NULL,
  "approvedBy" extensions.citext,
  "approvedAt" timestamp(0) without time zone,
  "createdBy" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_work_orders" PRIMARY KEY ("id"),
  CONSTRAINT "uq_work_orders_company_no" UNIQUE ("companyId", "woNo")
);
CREATE INDEX IF NOT EXISTS "idx_work_orders_company" ON work_orders ("companyId");
CREATE INDEX IF NOT EXISTS "idx_work_orders_contractor" ON work_orders ("contractorId");
CREATE INDEX IF NOT EXISTS "idx_work_orders_project" ON work_orders ("projectId");

CREATE TABLE IF NOT EXISTS work_order_items (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "woId" extensions.citext NOT NULL,
  "lineNo" integer DEFAULT 1 NOT NULL,
  "description" extensions.citext NOT NULL,
  "hsnSac" extensions.citext,
  "uom" extensions.citext,
  "quantity" numeric(18,4) DEFAULT 0 NOT NULL,
  "rate" numeric(18,4) DEFAULT 0 NOT NULL,
  "amount" numeric(18,4) DEFAULT 0 NOT NULL,
  CONSTRAINT "pk_work_order_items" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_work_order_items_wo" ON work_order_items ("woId");

CREATE TABLE IF NOT EXISTS work_order_measurements (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "woId" extensions.citext NOT NULL,
  "woItemId" extensions.citext NOT NULL,
  "measuredQuantity" numeric(18,4) NOT NULL,
  "measuredOn" date NOT NULL,
  "remarks" extensions.citext,
  "status" extensions.citext DEFAULT 'VERIFIED' NOT NULL,
  "verifiedBy" extensions.citext,
  "verifiedAt" timestamp(0) without time zone,
  "billId" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_work_order_measurements" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_wo_measurements_wo" ON work_order_measurements ("woId");
CREATE INDEX IF NOT EXISTS "idx_wo_measurements_item" ON work_order_measurements ("woItemId");

CREATE TABLE IF NOT EXISTS contractor_bills (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "billNo" extensions.citext NOT NULL,
  "billDate" date NOT NULL,
  "woId" extensions.citext NOT NULL,
  "contractorId" extensions.citext,
  "contractorName" extensions.citext NOT NULL,
  "projectId" extensions.citext,
  "periodFrom" date,
  "periodTo" date,
  "grossAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "retentionAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "advanceRecovery" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "deductions" numeric(18,4) DEFAULT 0 NOT NULL,
  "netPayable" numeric(18,4) DEFAULT 0 NOT NULL,
  "status" extensions.citext DEFAULT 'DRAFT' NOT NULL,
  "payableId" extensions.citext,
  "approvedBy" extensions.citext,
  "approvedAt" timestamp(0) without time zone,
  "createdBy" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_contractor_bills" PRIMARY KEY ("id"),
  CONSTRAINT "uq_contractor_bills_company_no" UNIQUE ("companyId", "billNo")
);
CREATE INDEX IF NOT EXISTS "idx_contractor_bills_wo" ON contractor_bills ("woId");
CREATE INDEX IF NOT EXISTS "idx_contractor_bills_company" ON contractor_bills ("companyId");

CREATE TABLE IF NOT EXISTS contractor_bill_items (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "billId" extensions.citext NOT NULL,
  "woItemId" extensions.citext NOT NULL,
  "description" extensions.citext,
  "quantity" numeric(18,4) DEFAULT 0 NOT NULL,
  "rate" numeric(18,4) DEFAULT 0 NOT NULL,
  "amount" numeric(18,4) DEFAULT 0 NOT NULL,
  CONSTRAINT "pk_contractor_bill_items" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_contractor_bill_items_bill" ON contractor_bill_items ("billId");
