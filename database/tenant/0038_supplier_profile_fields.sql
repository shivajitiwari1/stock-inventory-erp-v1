-- Supplier statutory / profile fields: GST No, PAN No, Company Type, Good Type.
-- Additive only: existing supplier rows keep NULL for the new columns.

ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS "gstNo" extensions.citext;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS "panNo" extensions.citext;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS "companyType" extensions.citext;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS "goodType" extensions.citext;
