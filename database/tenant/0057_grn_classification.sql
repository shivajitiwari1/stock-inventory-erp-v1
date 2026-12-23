-- Shared classification on GRN receipts (inherited from the Purchase Order).
-- No GST/payment-term fields: receiving stock is an internal movement and must
-- not create tax or payment obligations.
-- Additive only.

ALTER TABLE grn_receipts ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE grn_receipts ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE grn_receipts ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE grn_receipts ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_grn_project" ON grn_receipts ("projectId");
CREATE INDEX IF NOT EXISTS "idx_grn_department" ON grn_receipts ("departmentId");

-- Backfill projectId from the linked PO where the GRN is unmapped.
UPDATE grn_receipts g
   SET "projectId" = p."projectId"
  FROM purchase_orders p
 WHERE g."projectId" IS NULL AND g."poId" = p.id AND p."projectId" IS NOT NULL;
