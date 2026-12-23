-- Material Type master (mapped to Material Categories) and Product Master links
-- (categoryId, materialTypeId, brandId, uomId).
-- Additive only: existing products keep their legacy `category` / `unitType` values.

CREATE TABLE IF NOT EXISTS material_types (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "name" extensions.citext NOT NULL,
  "categoryId" extensions.citext,
  "status" extensions.citext DEFAULT 'ACTIVE' NOT NULL,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_material_types" PRIMARY KEY ("id"),
  CONSTRAINT "uq_material_types_company_category_name" UNIQUE ("companyId", "categoryId", "name")
);
CREATE INDEX IF NOT EXISTS "idx_material_types_company" ON material_types ("companyId");
CREATE INDEX IF NOT EXISTS "idx_material_types_category" ON material_types ("categoryId");

ALTER TABLE products ADD COLUMN IF NOT EXISTS "categoryId" extensions.citext;
ALTER TABLE products ADD COLUMN IF NOT EXISTS "materialTypeId" extensions.citext;
ALTER TABLE products ADD COLUMN IF NOT EXISTS "brandId" extensions.citext;
ALTER TABLE products ADD COLUMN IF NOT EXISTS "uomId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_products_category_id" ON products ("categoryId");
CREATE INDEX IF NOT EXISTS "idx_products_material_type" ON products ("materialTypeId");
CREATE INDEX IF NOT EXISTS "idx_products_brand" ON products ("brandId");
CREATE INDEX IF NOT EXISTS "idx_products_uom" ON products ("uomId");

-- Backfill categoryId from the legacy free-text category when the name matches.
UPDATE products p
   SET "categoryId" = c."id"
  FROM categories c
 WHERE p."categoryId" IS NULL
   AND p."category" <> ''
   AND c."companyId" = p."companyId"
   AND c."name" = p."category";
