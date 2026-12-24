-- Contractor Bills: shared classification (inherited from the Work Order),
-- GST slab reference with an immutable tax snapshot, payment-terms reference
-- with a snapshot, GST components and a payment due date.
-- Additive only.

ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "taxProfileId" extensions.citext;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "paymentTermsId" extensions.citext;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "taxSnapshot" extensions.citext;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "paymentTermSnapshot" extensions.citext;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "supplyType" extensions.citext;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "cgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "sgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "utgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "igstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE contractor_bills ADD COLUMN IF NOT EXISTS "dueDate" date;
CREATE INDEX IF NOT EXISTS "idx_contractor_bills_project" ON contractor_bills ("projectId");
CREATE INDEX IF NOT EXISTS "idx_contractor_bills_department" ON contractor_bills ("departmentId");
CREATE INDEX IF NOT EXISTS "idx_contractor_bills_tax" ON contractor_bills ("taxProfileId");
CREATE INDEX IF NOT EXISTS "idx_contractor_bills_payable" ON contractor_bills ("payableId");

-- Backfill classification and tax/payment-term references from the Work Order.
UPDATE contractor_bills b
   SET "projectId" = COALESCE(b."projectId", w."projectId"),
       "departmentId" = COALESCE(b."departmentId", w."departmentId"),
       "workLocationId" = COALESCE(b."workLocationId", w."workLocationId"),
       "costCentreId" = COALESCE(b."costCentreId", w."costCentreId"),
       "taxProfileId" = COALESCE(b."taxProfileId", w."taxProfileId"),
       "paymentTermsId" = COALESCE(b."paymentTermsId", w."paymentTermsId")
  FROM work_orders w
 WHERE b."woId" = w.id;
