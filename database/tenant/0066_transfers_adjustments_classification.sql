-- Stock transfers and stock adjustments: shared classification (additive).
-- Transfers already carry fromProjectId/toProjectId; the remaining dimensions
-- describe the requesting side. Adjustment items gain a bin reference so a
-- correction can be posted against a specific bin when bin tracking is on.

ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_stock_transfers_department" ON stock_transfers ("companyId", "departmentId");
CREATE INDEX IF NOT EXISTS "idx_stock_transfers_cost_centre" ON stock_transfers ("companyId", "costCentreId");

ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE stock_adjustment_items ADD COLUMN IF NOT EXISTS "binId" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_stock_adjustments_project" ON stock_adjustments ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_stock_adjustments_department" ON stock_adjustments ("companyId", "departmentId");
