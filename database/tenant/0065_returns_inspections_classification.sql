-- Returns and quality inspections: shared classification (additive).
-- Material returns inherit from the linked issue, purchase returns and quality
-- inspections from the GRN/PO chain. Each document stores its own snapshot ids.

ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE material_return_items ADD COLUMN IF NOT EXISTS "binId" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_material_returns_project" ON material_returns ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_material_returns_department" ON material_returns ("companyId", "departmentId");

ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_purchase_returns_project" ON purchase_returns ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_purchase_returns_department" ON purchase_returns ("companyId", "departmentId");

ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_quality_inspections_project" ON quality_inspections ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_quality_inspections_department" ON quality_inspections ("companyId", "departmentId");

-- Backfill from the linked GRN where the new columns are empty.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'grn_receipts' AND column_name = 'projectId') THEN
    EXECUTE 'UPDATE purchase_returns r SET "projectId" = g."projectId", "departmentId" = g."departmentId", "workLocationId" = g."workLocationId", "costCentreId" = g."costCentreId" FROM grn_receipts g WHERE r."grnId" = g.id AND r."projectId" IS NULL';
    EXECUTE 'UPDATE quality_inspections q SET "projectId" = g."projectId", "departmentId" = g."departmentId", "workLocationId" = g."workLocationId", "costCentreId" = g."costCentreId" FROM grn_receipts g WHERE q."grnId" = g.id AND q."projectId" IS NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'stock_issues' AND column_name = 'projectId') THEN
    EXECUTE 'UPDATE material_returns r SET "projectId" = si."projectId", "departmentId" = si."departmentId", "workLocationId" = si."workLocationId", "costCentreId" = si."costCentreId" FROM stock_issues si WHERE r."issueId" = si.id AND r."projectId" IS NULL';
  END IF;
END $$;
