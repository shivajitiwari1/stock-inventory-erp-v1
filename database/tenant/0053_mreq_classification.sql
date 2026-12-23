-- Shared transaction classification on Material Requisitions.
-- Additive only: legacy free-text projectSite/department/costCentre are preserved
-- and kept in sync with the selected masters for display.

ALTER TABLE mreq_requests ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE mreq_requests ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE mreq_requests ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE mreq_requests ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_mreq_project" ON mreq_requests ("projectId");
CREATE INDEX IF NOT EXISTS "idx_mreq_department" ON mreq_requests ("departmentId");
CREATE INDEX IF NOT EXISTS "idx_mreq_work_location" ON mreq_requests ("workLocationId");
CREATE INDEX IF NOT EXISTS "idx_mreq_cost_centre" ON mreq_requests ("costCentreId");
