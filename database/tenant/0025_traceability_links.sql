-- Procurement traceability links (additive, non-destructive).
-- Applied to existing tenant schemas on 2026-12-20; new tenants get these
-- columns from database/postgres/tenant.sql via platform.schema_template.
ALTER TABLE rfq_items ADD COLUMN IF NOT EXISTS "prItemId" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "rfqId" extensions.citext;
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS "quotationId" extensions.citext;
ALTER TABLE purchase_order_items ADD COLUMN IF NOT EXISTS "quotationItemId" extensions.citext;
