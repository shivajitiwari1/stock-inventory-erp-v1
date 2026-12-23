-- Material issues + reservations: shared classification (additive).
-- stock_issues.projectId and stock_reservations.projectId already exist; this
-- adds department / work location / cost centre and a bin reference so an
-- issue can be taken from a specific bin when the warehouse tracks bins.

ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS "binId" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_stock_issues_project" ON stock_issues ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_stock_issues_department" ON stock_issues ("companyId", "departmentId");
CREATE INDEX IF NOT EXISTS "idx_stock_issues_work_location" ON stock_issues ("companyId", "workLocationId");
CREATE INDEX IF NOT EXISTS "idx_stock_issues_cost_centre" ON stock_issues ("companyId", "costCentreId");
CREATE INDEX IF NOT EXISTS "idx_stock_issues_date" ON stock_issues ("companyId", "issueDate");

ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE stock_reservation_items ADD COLUMN IF NOT EXISTS "binId" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_stock_reservations_department" ON stock_reservations ("companyId", "departmentId");
CREATE INDEX IF NOT EXISTS "idx_stock_reservations_cost_centre" ON stock_reservations ("companyId", "costCentreId");

-- Backfill department from the contractor master where the issue has none and
-- the contractor records one (never guesses: only an explicit master value).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'contractors' AND column_name = 'departmentId') THEN
    EXECUTE 'UPDATE stock_issues si SET "departmentId" = c."departmentId" FROM contractors c WHERE si."departmentId" IS NULL AND si."contractorId" = c.id AND c."departmentId" IS NOT NULL';
  END IF;
END $$;
