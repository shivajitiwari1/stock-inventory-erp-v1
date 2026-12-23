-- Shared transaction classification on Purchase Requisitions.
-- Additive only; legacy projectSite/department text stays in sync for display.

ALTER TABLE purchase_requisitions ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE purchase_requisitions ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE purchase_requisitions ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE purchase_requisitions ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_pr_project" ON purchase_requisitions ("projectId");
CREATE INDEX IF NOT EXISTS "idx_pr_department" ON purchase_requisitions ("departmentId");
CREATE INDEX IF NOT EXISTS "idx_pr_work_location" ON purchase_requisitions ("workLocationId");
CREATE INDEX IF NOT EXISTS "idx_pr_cost_centre" ON purchase_requisitions ("costCentreId");
