-- Warehouse Location / Bin management.
-- Hierarchy: Company -> Project -> Warehouse -> Location/Zone -> Bin (optional rack/shelf/level).
-- Additive only: existing bins keep working as warehouse-less legacy rows, and every
-- existing warehouse with stock gets ONE explicitly identified "Unallocated" bin whose
-- balances mirror current inventory (no historical bin positions are invented).

CREATE TABLE IF NOT EXISTS warehouse_locations (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "warehouseId" extensions.citext NOT NULL,
  "code" extensions.citext NOT NULL,
  "name" extensions.citext NOT NULL,
  "locationType" extensions.citext DEFAULT 'STORAGE',
  "capacity" numeric(18,4),
  "capacityUnit" extensions.citext,
  "status" extensions.citext DEFAULT 'ACTIVE' NOT NULL,
  "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc') NOT NULL,
  CONSTRAINT "pk_warehouse_locations" PRIMARY KEY ("id"),
  CONSTRAINT "uq_warehouse_locations_company_wh_code" UNIQUE ("companyId", "warehouseId", "code")
);
CREATE INDEX IF NOT EXISTS "idx_warehouse_locations_company" ON warehouse_locations ("companyId");
CREATE INDEX IF NOT EXISTS "idx_warehouse_locations_warehouse" ON warehouse_locations ("warehouseId");

ALTER TABLE bins ADD COLUMN IF NOT EXISTS "warehouseId" extensions.citext;
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "locationId" extensions.citext;
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "rack" extensions.citext;
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "shelf" extensions.citext;
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "level" extensions.citext;
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "binType" extensions.citext DEFAULT 'GENERAL';
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "capacity" numeric(18,4);
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "capacityUnit" extensions.citext;
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "createdAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc');
ALTER TABLE bins ADD COLUMN IF NOT EXISTS "updatedAt" timestamp(0) without time zone DEFAULT (now() at time zone 'utc');
CREATE INDEX IF NOT EXISTS "idx_bins_warehouse" ON bins ("warehouseId");
CREATE INDEX IF NOT EXISTS "idx_bins_location" ON bins ("locationId");

-- Per-warehouse opt-in for bin tracking (off = warehouse-level operation as today).
ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "binTracking" smallint DEFAULT 0 NOT NULL;

-- Atomic bin-level balances. Sum per warehouse must reconcile with inventory totals.
CREATE TABLE IF NOT EXISTS bin_stock (
  "id" extensions.citext NOT NULL,
  "companyId" extensions.citext NOT NULL,
  "binId" extensions.citext NOT NULL,
  "productId" extensions.citext NOT NULL,
  "availableQuantity" integer DEFAULT 0 NOT NULL,
  "reservedQuantity" integer DEFAULT 0 NOT NULL,
  "damagedQuantity" integer DEFAULT 0 NOT NULL,
  "lostQuantity" integer DEFAULT 0 NOT NULL,
  "totalQuantity" integer DEFAULT 0 NOT NULL,
  "lastUpdated" extensions.citext NOT NULL,
  CONSTRAINT "pk_bin_stock" PRIMARY KEY ("id"),
  CONSTRAINT "uq_bin_stock_bin_product" UNIQUE ("binId", "productId")
);
CREATE INDEX IF NOT EXISTS "idx_bin_stock_company" ON bin_stock ("companyId");
CREATE INDEX IF NOT EXISTS "idx_bin_stock_product" ON bin_stock ("productId");

-- Ledger attribution for bin-level movements (bin-to-bin transfers, future postings).
ALTER TABLE stock_ledger ADD COLUMN IF NOT EXISTS "binId" extensions.citext;

-- Default (unallocated) bin for every warehouse that already holds stock.
INSERT INTO bins (id, "companyId", code, name, status, "warehouseId", "binType")
SELECT 'bin_unalloc_' || md5(w.id), w."companyId", 'UNALLOC-' || right(w.id, 6), 'Unallocated', 'ACTIVE', w.id, 'GENERAL'
FROM warehouses w
WHERE EXISTS (SELECT 1 FROM inventory i WHERE i."warehouseId" = w.id)
ON CONFLICT DO NOTHING;

-- Mirror current warehouse inventory into the unallocated bin (explicit, documented).
INSERT INTO bin_stock (id, "companyId", "binId", "productId", "availableQuantity", "reservedQuantity", "damagedQuantity", "lostQuantity", "totalQuantity", "lastUpdated")
SELECT 'bs_' || md5(i.id), i."companyId", b.id, i."productId",
       COALESCE(i."availableQuantity", 0), COALESCE(i."reservedQuantity", 0),
       COALESCE(i."damagedQuantity", 0), COALESCE(i."lostQuantity", 0),
       COALESCE(i."totalQuantity", 0), i."lastUpdated"
FROM inventory i
JOIN bins b ON b."warehouseId" = i."warehouseId" AND b.code = 'UNALLOC-' || right(i."warehouseId", 6)
ON CONFLICT ("binId", "productId") DO NOTHING;
