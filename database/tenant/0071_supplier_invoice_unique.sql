-- Guard supplier invoice numbers against concurrent duplicate creation.
-- Matches the API rule: unique per company among non-rejected invoices.
-- Additive and idempotent.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_supplier_invoices_company_invoice_no"
  ON "supplier_invoices" ("companyId", "invoiceNo")
  WHERE "invoiceNo" IS NOT NULL AND "status" <> 'REJECTED';
