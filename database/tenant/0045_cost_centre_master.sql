-- Cost centre master: project/department association, hierarchy and budget reference.
-- Additive only; existing cost centres keep NULL for the new columns.

ALTER TABLE cost_centres ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE cost_centres ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE cost_centres ADD COLUMN IF NOT EXISTS "parentId" extensions.citext;
ALTER TABLE cost_centres ADD COLUMN IF NOT EXISTS "budgetReference" extensions.citext;
ALTER TABLE cost_centres ADD COLUMN IF NOT EXISTS "budgetAmount" numeric(18,2);
CREATE INDEX IF NOT EXISTS "idx_cost_centres_project" ON cost_centres ("projectId");
CREATE INDEX IF NOT EXISTS "idx_cost_centres_department" ON cost_centres ("departmentId");
CREATE INDEX IF NOT EXISTS "idx_cost_centres_parent" ON cost_centres ("parentId");
