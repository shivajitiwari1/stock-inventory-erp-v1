-- Shared-warehouse stock allocation (additive).
-- A shared warehouse holds a common inventory balance; stock_allocations tracks
-- how much of that balance is committed to each project. Project-owned
-- warehouses do not need allocation rows (ownership is implicit).

ALTER TABLE stock_ledger ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_stock_ledger_project" ON stock_ledger ("companyId", "projectId");

CREATE TABLE IF NOT EXISTS stock_allocations (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "projectId" extensions.citext NOT NULL,
  "productId" extensions.citext NOT NULL,
  "warehouseId" extensions.citext NOT NULL,
  "quantity" numeric(18,4) DEFAULT 0 NOT NULL,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_stock_allocations" PRIMARY KEY ("id"),
  CONSTRAINT "uq_stock_allocations_proj_prod_wh" UNIQUE ("projectId", "productId", "warehouseId")
);

CREATE INDEX IF NOT EXISTS "idx_stock_allocations_company" ON stock_allocations ("companyId");
CREATE INDEX IF NOT EXISTS "idx_stock_allocations_warehouse" ON stock_allocations ("warehouseId");
CREATE INDEX IF NOT EXISTS "idx_stock_allocations_product" ON stock_allocations ("productId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_stock_allocations_project') THEN
    ALTER TABLE stock_allocations ADD CONSTRAINT "fk_stock_allocations_project"
      FOREIGN KEY ("projectId") REFERENCES projects ("id") ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_stock_allocations_product') THEN
    ALTER TABLE stock_allocations ADD CONSTRAINT "fk_stock_allocations_product"
      FOREIGN KEY ("productId") REFERENCES products ("id") ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_stock_allocations_warehouse') THEN
    ALTER TABLE stock_allocations ADD CONSTRAINT "fk_stock_allocations_warehouse"
      FOREIGN KEY ("warehouseId") REFERENCES warehouses ("id") ON DELETE RESTRICT;
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON stock_allocations TO erp_runtime;
  END IF;
END $$;
