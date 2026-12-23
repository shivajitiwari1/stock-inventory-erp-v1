-- Platform audit log table.
-- `lib/controlDb.ts` audit() writes platform-level events (including MFA
-- challenge outcomes) via the platform pool, but audit_logs only existed in
-- tenant schemas. Its absence made /api/platform/mfa fail with 42P01 on
-- every verify attempt. Additive CREATE TABLE only; no existing data changed.

CREATE TABLE IF NOT EXISTS platform.audit_logs (
  "id" extensions.citext NOT NULL,
  "action" extensions.citext NOT NULL,
  "entityType" extensions.citext,
  "entityId" extensions.citext,
  "userId" extensions.citext,
  "userName" extensions.citext,
  "changes" extensions.citext,
  "timestamp" extensions.citext NOT NULL,
  "ipAddress" extensions.citext,
  "details" extensions.citext,
  "companyId" extensions.citext,
  CONSTRAINT "pk_platform_audit_logs" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "idx_platform_audit_logs_company" ON platform.audit_logs ("companyId");
CREATE INDEX IF NOT EXISTS "idx_platform_audit_logs_entity" ON platform.audit_logs ("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "idx_platform_audit_logs_timestamp" ON platform.audit_logs ("timestamp");

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON platform.audit_logs TO erp_runtime;
  END IF;
END $$;
