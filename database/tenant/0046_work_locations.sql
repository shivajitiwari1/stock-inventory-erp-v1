-- Work Location master: site locations kept separate from warehouse bins.
-- Flexible hierarchy: Company -> Project -> Tower/Block -> Floor -> Work Area (nested via parentId).
-- Additive only.

CREATE TABLE IF NOT EXISTS work_locations (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "projectId" extensions.citext NOT NULL,
  "parentId" extensions.citext,
  "code" extensions.citext NOT NULL,
  "name" extensions.citext NOT NULL,
  "locationType" extensions.citext DEFAULT 'WORK_AREA',
  "description" extensions.citext,
  "status" extensions.citext DEFAULT 'ACTIVE' NOT NULL,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_work_locations" PRIMARY KEY ("id"),
  CONSTRAINT "uq_work_locations_company_project_code" UNIQUE ("companyId", "projectId", "code")
);
CREATE INDEX IF NOT EXISTS "idx_work_locations_company" ON work_locations ("companyId");
CREATE INDEX IF NOT EXISTS "idx_work_locations_project" ON work_locations ("projectId");
CREATE INDEX IF NOT EXISTS "idx_work_locations_parent" ON work_locations ("parentId");
