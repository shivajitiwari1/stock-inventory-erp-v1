-- Supplier Quotations: shared classification (inherited from the RFQ), GST slab
-- reference with an immutable tax snapshot, payment-terms reference with a
-- snapshot and the GST component amounts of the quoted value.
-- Additive only; legacy columns are unchanged.

ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "taxProfileId" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "paymentTermsId" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "taxSnapshot" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "paymentTermSnapshot" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "supplyType" extensions.citext;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "taxableAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "cgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "sgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "utgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS "igstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_supplier_quotations_project" ON supplier_quotations ("projectId");
CREATE INDEX IF NOT EXISTS "idx_supplier_quotations_department" ON supplier_quotations ("departmentId");
CREATE INDEX IF NOT EXISTS "idx_supplier_quotations_tax" ON supplier_quotations ("taxProfileId");
CREATE INDEX IF NOT EXISTS "idx_supplier_quotations_payment_terms" ON supplier_quotations ("paymentTermsId");

-- Backfill classification from the RFQ the quotation answers.
UPDATE supplier_quotations q
   SET "projectId" = COALESCE(q."projectId", r."projectId"),
       "departmentId" = COALESCE(q."departmentId", r."departmentId"),
       "workLocationId" = COALESCE(q."workLocationId", r."workLocationId"),
       "costCentreId" = COALESCE(q."costCentreId", r."costCentreId")
  FROM rfqs r
 WHERE q."rfqId" = r.id;
