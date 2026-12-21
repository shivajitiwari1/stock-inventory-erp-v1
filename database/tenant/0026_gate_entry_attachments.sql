-- Gate entry document attachments (additive, non-destructive).
-- New tenants get this from database/postgres/tenant.sql; existing tenant
-- schemas must apply this file once.
CREATE TABLE IF NOT EXISTS gate_entry_attachments (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "gateEntryId" extensions.citext NOT NULL,
  "category" extensions.citext DEFAULT 'GATE_ENTRY' NOT NULL,
  "fileName" extensions.citext NOT NULL,
  "storedPath" extensions.citext NOT NULL,
  "mimeType" extensions.citext NOT NULL,
  "sizeBytes" bigint NOT NULL,
  "sha256" extensions.citext NOT NULL,
  "uploadedBy" extensions.citext,
  "uploadedByName" extensions.citext,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_gate_entry_attachments" PRIMARY KEY ("id"),
  CONSTRAINT "uq_gate_entry_attach_dedupe" UNIQUE ("gateEntryId", "sha256")
);
CREATE INDEX IF NOT EXISTS "idx_gate_entry_attach_company" ON "gate_entry_attachments" ("companyId");
CREATE INDEX IF NOT EXISTS "idx_gate_entry_attach_entry" ON "gate_entry_attachments" ("gateEntryId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_gate_entry_attach_entry') THEN
    ALTER TABLE "gate_entry_attachments" ADD CONSTRAINT "fk_gate_entry_attach_entry"
      FOREIGN KEY ("gateEntryId") REFERENCES "gate_entries" ("id") ON DELETE CASCADE ON UPDATE RESTRICT;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "gate_entry_attachments" TO erp_runtime;
  END IF;
END $$;
