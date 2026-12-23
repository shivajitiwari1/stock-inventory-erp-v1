-- GST tax configuration foundation.
-- Additive only: existing rates keep their values; new fields default to NULL/TAXABLE.

ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS "effectiveFrom" date;
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS "effectiveTo" date;
ALTER TABLE tax_rates ADD COLUMN IF NOT EXISTS "taxCategory" extensions.citext DEFAULT 'TAXABLE';
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS "state" extensions.citext;
ALTER TABLE products ADD COLUMN IF NOT EXISTS "hsnCode" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "sacCode" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_tax_rates_effective" ON tax_rates ("effectiveFrom", "effectiveTo");
