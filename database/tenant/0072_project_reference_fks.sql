-- Corrective additive migration: ensure project/allocation foreign keys exist
-- in every tenant schema.
--
-- 0032/0033/0035 checked pg_constraint by conname without schema scoping, so
-- schemas applied after the first tenant could skip their foreign keys. This
-- migration is idempotent and scopes every check to the current schema.
-- Existing 0032/0033/0035 files stay unchanged for applied checksums.

DO $$
DECLARE
  t text;
  target regclass;
  fk_name text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'purchase_orders', 'grn_receipts', 'supplier_invoices', 'mreq_requests',
    'purchase_requisitions', 'gate_entries', 'stock_issues', 'supply_receipts',
    'stock_reservations'
  ]
  LOOP
    target := to_regclass(format('%I.%I', current_schema(), t));
    IF target IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS "projectId" extensions.citext', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I ("projectId")', 'idx_' || t || '_project', t);

    fk_name := 'fk_' || t || '_project';
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = target AND conname = fk_name
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY ("projectId") REFERENCES projects(id) ON DELETE SET NULL',
        t, fk_name
      );
    END IF;
  END LOOP;

  target := to_regclass(format('%I.%I', current_schema(), 'stock_allocations'));
  IF target IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = target AND conname = 'fk_stock_allocations_project'
    ) THEN
      ALTER TABLE "stock_allocations" ADD CONSTRAINT "fk_stock_allocations_project"
        FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = target AND conname = 'fk_stock_allocations_product'
    ) THEN
      ALTER TABLE "stock_allocations" ADD CONSTRAINT "fk_stock_allocations_product"
        FOREIGN KEY ("productId") REFERENCES "products" ("id") ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = target AND conname = 'fk_stock_allocations_warehouse'
    ) THEN
      ALTER TABLE "stock_allocations" ADD CONSTRAINT "fk_stock_allocations_warehouse"
        FOREIGN KEY ("warehouseId") REFERENCES "warehouses" ("id") ON DELETE RESTRICT;
    END IF;
  END IF;
END $$;
