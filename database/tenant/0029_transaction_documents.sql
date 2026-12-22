-- Generic supporting documents for transaction records (PO, DMR, supplier invoice, etc.)
-- Postgres port of database/migrations/0029_transaction_documents.sql.
CREATE TABLE IF NOT EXISTS transaction_documents (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "entityType" extensions.citext NOT NULL,
  "entityId" extensions.citext NOT NULL,
  "category" extensions.citext NOT NULL DEFAULT 'SUPPORTING_DOCUMENT',
  "fileName" extensions.citext NOT NULL,
  "storedPath" extensions.citext NOT NULL,
  "mimeType" extensions.citext NOT NULL,
  "sizeBytes" bigint NOT NULL,
  "sha256" extensions.citext NOT NULL,
  "uploadedBy" extensions.citext,
  "uploadedByName" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_transaction_documents" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_tdoc_entity" ON transaction_documents ("companyId", "entityType", "entityId");
CREATE INDEX IF NOT EXISTS "idx_tdoc_hash" ON transaction_documents ("companyId", "entityType", "entityId", "sha256");
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "transaction_documents" TO erp_runtime;
  END IF;
END $$;
