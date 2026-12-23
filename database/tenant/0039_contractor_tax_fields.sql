-- Contractor / Worker statutory fields: GST No, PAN No.
-- Additive only: existing contractor rows keep NULL for the new columns.

ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "gstNo" extensions.citext;
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS "panNo" extensions.citext;
