-- Department master: head, description and project scoping.
-- Additive only; existing departments keep NULL for the new columns.

ALTER TABLE departments ADD COLUMN IF NOT EXISTS "headName" extensions.citext;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS "description" extensions.citext;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_departments_project" ON departments ("projectId");
