-- Shared transaction classification on RFQs.
-- Additive only.

ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE rfqs ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_rfqs_project" ON rfqs ("projectId");
CREATE INDEX IF NOT EXISTS "idx_rfqs_department" ON rfqs ("departmentId");
