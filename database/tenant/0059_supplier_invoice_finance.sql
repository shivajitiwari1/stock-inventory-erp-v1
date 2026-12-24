-- Supplier Invoices: shared classification (inherited from the GRN/PO), GST
-- slab reference with an immutable tax snapshot, payment-terms reference with a
-- snapshot, GST component amounts, line-level GST and the Accounts Payable link
-- created on approval. This is the single canonical supplier-invoice finance
-- migration (the former 0058_supplier_invoice_finance_fields content is merged
-- here). Additive only.

ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "departmentId" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "workLocationId" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "costCentreId" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "taxProfileId" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "paymentTermsId" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "taxSnapshot" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "paymentTermSnapshot" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "supplyType" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "supplierGstin" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "companyGstin" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "placeOfSupplyState" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "cgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "sgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "utgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "igstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "payableId" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "approvedBy" extensions.citext;
ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS "approvedAt" timestamp(0) without time zone;
CREATE INDEX IF NOT EXISTS "idx_supplier_invoices_po" ON supplier_invoices ("poId");
CREATE INDEX IF NOT EXISTS "idx_supplier_invoices_grn" ON supplier_invoices ("grnId");
CREATE INDEX IF NOT EXISTS "idx_supplier_invoices_project" ON supplier_invoices ("companyId", "projectId");
CREATE INDEX IF NOT EXISTS "idx_supplier_invoices_department" ON supplier_invoices ("companyId", "departmentId");
CREATE INDEX IF NOT EXISTS "idx_supplier_invoices_tax" ON supplier_invoices ("taxProfileId");
CREATE INDEX IF NOT EXISTS "idx_supplier_invoices_payable" ON supplier_invoices ("payableId");

-- Line-level GST (tax snapshot per line so a later slab change never rewrites it).
ALTER TABLE supplier_invoice_items ADD COLUMN IF NOT EXISTS "hsn" extensions.citext;
ALTER TABLE supplier_invoice_items ADD COLUMN IF NOT EXISTS "cgstPercent" numeric(9,4);
ALTER TABLE supplier_invoice_items ADD COLUMN IF NOT EXISTS "sgstPercent" numeric(9,4);
ALTER TABLE supplier_invoice_items ADD COLUMN IF NOT EXISTS "igstPercent" numeric(9,4);
ALTER TABLE supplier_invoice_items ADD COLUMN IF NOT EXISTS "cgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_invoice_items ADD COLUMN IF NOT EXISTS "sgstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_invoice_items ADD COLUMN IF NOT EXISTS "igstAmount" numeric(18,4) DEFAULT 0 NOT NULL;
ALTER TABLE supplier_invoice_items ADD COLUMN IF NOT EXISTS "taxSnapshot" extensions.citext;

-- Backfill classification from the GRN the invoice is matched against.
UPDATE supplier_invoices i
   SET "projectId" = COALESCE(i."projectId", g."projectId"),
       "departmentId" = COALESCE(i."departmentId", g."departmentId"),
       "workLocationId" = COALESCE(i."workLocationId", g."workLocationId"),
       "costCentreId" = COALESCE(i."costCentreId", g."costCentreId")
  FROM grn_receipts g
 WHERE i."grnId" = g.id;
