-- Migration 0024: MRN (Material Received Note) tables.
-- PostgreSQL-compatible, idempotent conversion of the legacy MySQL DDL so the
-- additive runner can genuinely execute and record it on existing schemas.
-- New tenants receive the same structures from database/postgres/tenant.sql.

CREATE TABLE IF NOT EXISTS "mrn_documents" (
  "id" extensions.citext NOT NULL,
  "mrnId" extensions.citext NOT NULL,
  "fileName" extensions.citext NOT NULL,
  "filePath" extensions.citext NOT NULL,
  "fileSize" integer NOT NULL,
  "mimeType" extensions.citext NOT NULL,
  "uploadedBy" extensions.citext NOT NULL,
  "uploadedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_mrn_documents" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_mrn_documents_idx_mrn_doc_mrn" ON "mrn_documents" ("mrnId");

CREATE TABLE IF NOT EXISTS "mrn_items" (
  "id" extensions.citext NOT NULL,
  "mrnId" extensions.citext NOT NULL,
  "poItemId" extensions.citext,
  "productId" extensions.citext NOT NULL,
  "productName" extensions.citext NOT NULL,
  "unit" extensions.citext DEFAULT 'PCS',
  "orderedQty" integer DEFAULT 0,
  "previousReceivedQty" integer DEFAULT 0,
  "receivedQty" integer NOT NULL,
  "acceptedQty" integer DEFAULT 0,
  "rejectedQty" integer DEFAULT 0,
  "damagedQty" integer DEFAULT 0,
  "rate" double precision DEFAULT 0,
  "qualityStatus" extensions.citext DEFAULT 'PENDING',
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_mrn_items" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_mrn_items_idx_mrn_items_mrn" ON "mrn_items" ("mrnId");
CREATE INDEX IF NOT EXISTS "idx_mrn_items_idx_mrn_items_poitem" ON "mrn_items" ("poItemId");
CREATE INDEX IF NOT EXISTS "idx_mrn_items_idx_mrn_items_product" ON "mrn_items" ("productId");

CREATE TABLE IF NOT EXISTS "mrn_receipts" (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "docNo" extensions.citext NOT NULL,
  "poId" extensions.citext,
  "supplierId" extensions.citext,
  "supplierName" extensions.citext,
  "warehouseId" extensions.citext NOT NULL,
  "projectSite" extensions.citext,
  "gateEntryNo" extensions.citext,
  "challanNo" extensions.citext,
  "billNo" extensions.citext,
  "vehicleNo" extensions.citext,
  "receivedBy" extensions.citext,
  "inspectedBy" extensions.citext,
  "receiptDate" date,
  "mrnDate" date,
  "billDate" date,
  "storeEntryNo" extensions.citext,
  "projectName" extensions.citext,
  "projectAddress" extensions.citext,
  "status" extensions.citext DEFAULT 'DRAFT' NOT NULL,
  "remarks" extensions.citext,
  "createdBy" extensions.citext NOT NULL,
  "postedBy" extensions.citext,
  "postedAt" timestamp(0) without time zone,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_mrn_receipts" PRIMARY KEY ("id"),
  CONSTRAINT "uq_mrn_receipts_uq_mrn_docno" UNIQUE ("companyId", "docNo")
);
CREATE INDEX IF NOT EXISTS "idx_mrn_receipts_idx_mrn_company" ON "mrn_receipts" ("companyId");
CREATE INDEX IF NOT EXISTS "idx_mrn_receipts_idx_mrn_created" ON "mrn_receipts" ("createdAt");
CREATE INDEX IF NOT EXISTS "idx_mrn_receipts_idx_mrn_po" ON "mrn_receipts" ("poId");
CREATE INDEX IF NOT EXISTS "idx_mrn_receipts_idx_mrn_status" ON "mrn_receipts" ("status");
CREATE INDEX IF NOT EXISTS "idx_mrn_receipts_idx_mrn_supplier" ON "mrn_receipts" ("supplierId");
CREATE INDEX IF NOT EXISTS "idx_mrn_receipts_idx_mrn_warehouse" ON "mrn_receipts" ("warehouseId");

-- Create MRN foreign keys when absent, scoped to the current tenant schema.
DO $$
DECLARE
  target regclass;
  fk_name text;
BEGIN
  target := to_regclass(format('%I.%I', current_schema(), 'mrn_documents'));
  IF target IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = target AND conname = 'fk_mrn_documents_fk_mrn_doc_mrn'
  ) THEN
    ALTER TABLE "mrn_documents" ADD CONSTRAINT "fk_mrn_documents_fk_mrn_doc_mrn"
      FOREIGN KEY ("mrnId") REFERENCES "mrn_receipts" ("id") ON DELETE CASCADE ON UPDATE RESTRICT;
  END IF;

  target := to_regclass(format('%I.%I', current_schema(), 'mrn_items'));
  IF target IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = target AND conname = 'fk_mrn_items_fk_mrn_items_mrn'
  ) THEN
    ALTER TABLE "mrn_items" ADD CONSTRAINT "fk_mrn_items_fk_mrn_items_mrn"
      FOREIGN KEY ("mrnId") REFERENCES "mrn_receipts" ("id") ON DELETE CASCADE ON UPDATE RESTRICT;
  END IF;
  IF target IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = target AND conname = 'fk_mrn_items_fk_mrn_items_product'
  ) THEN
    ALTER TABLE "mrn_items" ADD CONSTRAINT "fk_mrn_items_fk_mrn_items_product"
      FOREIGN KEY ("productId") REFERENCES "products" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
  END IF;
END $$;

-- Keep updatedAt populated on updates (matches the tenant template triggers).
CREATE OR REPLACE FUNCTION "trg_mrn_items_updatedAt_upd"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW."updatedAt" := (now() at time zone 'utc'); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS "trg_mrn_items_updatedAt_upd" ON "mrn_items";
CREATE TRIGGER "trg_mrn_items_updatedAt_upd" BEFORE UPDATE ON "mrn_items" FOR EACH ROW EXECUTE FUNCTION "trg_mrn_items_updatedAt_upd"();

CREATE OR REPLACE FUNCTION "trg_mrn_receipts_updatedAt_upd"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW."updatedAt" := (now() at time zone 'utc'); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS "trg_mrn_receipts_updatedAt_upd" ON "mrn_receipts";
CREATE TRIGGER "trg_mrn_receipts_updatedAt_upd" BEFORE UPDATE ON "mrn_receipts" FOR EACH ROW EXECUTE FUNCTION "trg_mrn_receipts_updatedAt_upd"();

-- Seed the MRN document sequence once per active company (idempotent).
INSERT INTO "document_sequences" ("id", "companyId", "docType", "fiscalYear", "prefix", "nextNumber", "width")
SELECT 'seq_' || c."id" || '_MRN_2026-2027', c."id", 'MRN', '2026-2027', 'MRN-', 1, 5
FROM "companies" c
WHERE c."status" IN ('ACTIVE', 'SUSPENDED')
  AND NOT EXISTS (
    SELECT 1 FROM "document_sequences" ds
    WHERE ds."companyId" = c."id"
      AND ds."docType" = 'MRN'
      AND ds."fiscalYear" = '2026-2027'
  )
ON CONFLICT DO NOTHING;
