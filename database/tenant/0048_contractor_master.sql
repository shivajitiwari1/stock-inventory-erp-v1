-- Contractor master completion: identity, category, GST/tax, payment terms,
-- project/department scope, bank details and status.
-- Additive only; existing contractors keep NULL for the new columns.

ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "code" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "category" extensions.citext DEFAULT 'OTHER';
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "email" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "state" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "address" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "taxProfileId" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "paymentTermsId" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "bankAccountName" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "bankAccountNo" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "bankIfsc" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "bankName" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "status" extensions.citext DEFAULT 'ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS "uq_contractors_company_code" ON contractors ("companyId", "code") WHERE "code" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_contractors_project" ON contractors ("projectId");
CREATE INDEX IF NOT EXISTS "idx_contractors_department" ON contractors ("departmentId");
