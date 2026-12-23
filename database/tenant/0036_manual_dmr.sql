-- Manual DMR (Daily Material Register) entries.
-- Additive only: imported historical register tables (dmr_import_*) are untouched.
-- Manual entries never post stock; GRN/MRN workflow remains the only stock posting path.

CREATE TABLE IF NOT EXISTS dmr_entries (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "docNo" extensions.citext NOT NULL,
  "projectId" extensions.citext NOT NULL,
  "projectName" extensions.citext NOT NULL,
  "warehouseId" extensions.citext NOT NULL,
  "warehouseName" extensions.citext NOT NULL,
  "storeEntryNo" extensions.citext,
  "entryDate" date,
  "mrnNo" extensions.citext,
  "mrnDate" date,
  "grnId" extensions.citext,
  "grnNo" extensions.citext,
  "poId" extensions.citext,
  "poNo" extensions.citext,
  "materialReceiptDate" date NOT NULL,
  "gateEntryNo" extensions.citext,
  "supplierId" extensions.citext,
  "supplierName" extensions.citext,
  "billNo" extensions.citext,
  "billDate" date,
  "challanNo" extensions.citext,
  "challanDate" date,
  "vehicleNo" extensions.citext,
  "receivedBy" extensions.citext,
  "inspectedBy" extensions.citext,
  "department" extensions.citext,
  "remarks" extensions.citext,
  "subtotal" numeric(18,4) DEFAULT 0 NOT NULL,
  "discountAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxableAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "freightAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "totalAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "entrySource" extensions.citext DEFAULT 'MANUAL' NOT NULL,
  "status" extensions.citext DEFAULT 'DRAFT' NOT NULL,
  "batchId" extensions.citext,
  "createdBy" extensions.citext,
  "createdByName" extensions.citext,
  "updatedBy" extensions.citext,
  "submittedBy" extensions.citext,
  "submittedAt" timestamp(0) without time zone,
  "approvedBy" extensions.citext,
  "approvedAt" timestamp(0) without time zone,
  "rejectedBy" extensions.citext,
  "rejectedAt" timestamp(0) without time zone,
  "rejectionReason" extensions.citext,
  "cancelledBy" extensions.citext,
  "cancelledAt" timestamp(0) without time zone,
  "version" integer DEFAULT 1 NOT NULL,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_dmr_entries" PRIMARY KEY ("id"),
  CONSTRAINT "uq_dmr_entries_doc" UNIQUE ("companyId", "docNo")
);
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_company_status" ON dmr_entries ("companyId", "status");
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_company_project" ON dmr_entries ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_company_warehouse" ON dmr_entries ("companyId", "warehouseId");
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_company_date" ON dmr_entries ("companyId", "materialReceiptDate");
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_company_supplier" ON dmr_entries ("companyId", "supplierName");
-- One live DMR mapping per GRN receipt (cancelled entries are excluded).
CREATE UNIQUE INDEX IF NOT EXISTS "uq_dmr_entries_live_grn" ON dmr_entries ("companyId", "grnId") WHERE "grnId" IS NOT NULL AND "status" <> 'CANCELLED';

CREATE OR REPLACE FUNCTION "trg_dmr_entries_updatedAt_upd"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW."updatedAt" := (now() at time zone 'utc'); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS "trg_dmr_entries_updatedAt_upd" ON dmr_entries;
CREATE TRIGGER "trg_dmr_entries_updatedAt_upd" BEFORE UPDATE ON dmr_entries FOR EACH ROW EXECUTE FUNCTION "trg_dmr_entries_updatedAt_upd"();

CREATE TABLE IF NOT EXISTS dmr_entry_items (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "entryId" extensions.citext NOT NULL,
  "lineNo" integer DEFAULT 1 NOT NULL,
  "productId" extensions.citext,
  "productCode" extensions.citext,
  "materialName" extensions.citext NOT NULL,
  "description" extensions.citext,
  "category" extensions.citext,
  "qty" numeric(18,4) NOT NULL,
  "uom" extensions.citext NOT NULL,
  "rate" numeric(18,6) DEFAULT 0 NOT NULL,
  "discountPercent" numeric(10,4),
  "discountAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxableAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "taxPercent" numeric(10,4),
  "taxAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "totalAmount" numeric(18,4) DEFAULT 0 NOT NULL,
  "remarks" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_dmr_entry_items" PRIMARY KEY ("id"),
  CONSTRAINT "fk_dmr_entry_items_entry" FOREIGN KEY ("entryId") REFERENCES dmr_entries("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "idx_dmr_entry_items_entry" ON dmr_entry_items ("entryId", "lineNo");
CREATE INDEX IF NOT EXISTS "idx_dmr_entry_items_company_material" ON dmr_entry_items ("companyId", "materialName");

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON dmr_entries TO erp_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON dmr_entry_items TO erp_runtime;
  END IF;
END $$;
