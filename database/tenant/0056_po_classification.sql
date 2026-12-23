-- Purchase Orders: shared classification + tax/payment-term references and snapshots.
-- Additive only; legacy projectSite/department/paymentTerms text is preserved.

ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "taxProfileId" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "paymentTermsId" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "taxSnapshot" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "paymentTermSnapshot" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_po_project" ON purchase_orders ("projectId");
CREATE INDEX IF NOT EXISTS "idx_po_department" ON purchase_orders ("departmentId");
CREATE INDEX IF NOT EXISTS "idx_po_payment_terms" ON purchase_orders ("paymentTermsId");
