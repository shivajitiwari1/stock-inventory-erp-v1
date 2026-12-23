-- DMR (Daily Material Register) header classification (additive).
-- projectId already exists on dmr_entries; this adds the remaining shared
-- classification fields so a manual DMR records the same dimensions as the
-- documents it is derived from. Stock is never posted from DMR.

ALTER TABLE dmr_entries ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE dmr_entries ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE dmr_entries ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_dmr_department" ON dmr_entries ("departmentId");
CREATE INDEX IF NOT EXISTS "idx_dmr_work_location" ON dmr_entries ("workLocationId");
CREATE INDEX IF NOT EXISTS "idx_dmr_cost_centre" ON dmr_entries ("costCentreId");

-- Backfill from the linked GRN first, then from the PO, only where the DMR has
-- no value yet. Column existence is checked so this is safe on older schemas.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'grn_receipts' AND column_name = 'departmentId') THEN
    EXECUTE 'UPDATE dmr_entries d SET "departmentId" = g."departmentId" FROM grn_receipts g WHERE d."departmentId" IS NULL AND d."grnId" = g.id AND g."departmentId" IS NOT NULL';
    EXECUTE 'UPDATE dmr_entries d SET "workLocationId" = g."workLocationId" FROM grn_receipts g WHERE d."workLocationId" IS NULL AND d."grnId" = g.id AND g."workLocationId" IS NOT NULL';
    EXECUTE 'UPDATE dmr_entries d SET "costCentreId" = g."costCentreId" FROM grn_receipts g WHERE d."costCentreId" IS NULL AND d."grnId" = g.id AND g."costCentreId" IS NOT NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'purchase_orders' AND column_name = 'costCentreId') THEN
    EXECUTE 'UPDATE dmr_entries d SET "departmentId" = p."departmentId" FROM purchase_orders p WHERE d."departmentId" IS NULL AND d."poId" = p.id AND p."departmentId" IS NOT NULL';
    EXECUTE 'UPDATE dmr_entries d SET "workLocationId" = p."workLocationId" FROM purchase_orders p WHERE d."workLocationId" IS NULL AND d."poId" = p.id AND p."workLocationId" IS NOT NULL';
    EXECUTE 'UPDATE dmr_entries d SET "costCentreId" = p."costCentreId" FROM purchase_orders p WHERE d."costCentreId" IS NULL AND d."poId" = p.id AND p."costCentreId" IS NOT NULL';
  END IF;
END $$;
