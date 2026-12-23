-- 0070_inventory_ops_classification.sql
-- Agent 2 request (authored by Agent 1 as migration owner, reserved range 0070+)
-- Inventory/ops classification + cost/bin snapshot columns.
-- Additive/idempotent.

-- Stock issues: classification + cost/bin snapshot
ALTER TABLE "stock_issues" ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE "stock_issues" ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE "stock_issues" ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE "stock_issues" ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE "stock_issues" ADD COLUMN IF NOT EXISTS "binId" extensions.citext;
ALTER TABLE "stock_issues" ADD COLUMN IF NOT EXISTS "unitCostSnapshot" numeric(18,4);
CREATE INDEX IF NOT EXISTS "idx_stock_issues_project" ON "stock_issues" ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_stock_issues_department" ON "stock_issues" ("companyId", "departmentId");
CREATE INDEX IF NOT EXISTS "idx_stock_issues_work_location" ON "stock_issues" ("companyId", "workLocationId");
CREATE INDEX IF NOT EXISTS "idx_stock_issues_cost_centre" ON "stock_issues" ("companyId", "costCentreId");

-- Material returns
ALTER TABLE "material_returns" ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE "material_returns" ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE "material_returns" ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE "material_returns" ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_material_returns_project" ON "material_returns" ("companyId", "projectId");

-- Stock adjustments
ALTER TABLE "stock_adjustments" ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE "stock_adjustments" ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE "stock_adjustments" ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE "stock_adjustments" ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_stock_adjustments_project" ON "stock_adjustments" ("companyId", "projectId");

-- Purchase returns
ALTER TABLE "purchase_returns" ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE "purchase_returns" ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE "purchase_returns" ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE "purchase_returns" ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_purchase_returns_project" ON "purchase_returns" ("companyId", "projectId");

-- Reservations
ALTER TABLE "stock_reservations" ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE "stock_reservations" ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE "stock_reservations" ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE "stock_reservations" ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE "stock_reservations" ADD COLUMN IF NOT EXISTS "fulfilledByIssueId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_stock_reservations_project" ON "stock_reservations" ("companyId", "projectId");

-- Quality inspections
ALTER TABLE "quality_inspections" ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE "quality_inspections" ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE "quality_inspections" ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE "quality_inspections" ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;

-- Stock transfers bins
ALTER TABLE "stock_transfers" ADD COLUMN IF NOT EXISTS "binId" extensions.citext;
ALTER TABLE "stock_transfers" ADD COLUMN IF NOT EXISTS "toBinId" extensions.citext;

-- DMR entries classification
ALTER TABLE "dmr_entries" ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE "dmr_entries" ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE "dmr_entries" ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_department" ON "dmr_entries" ("companyId", "departmentId");
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_work_location" ON "dmr_entries" ("companyId", "workLocationId");
CREATE INDEX IF NOT EXISTS "idx_dmr_entries_cost_centre" ON "dmr_entries" ("companyId", "costCentreId");
