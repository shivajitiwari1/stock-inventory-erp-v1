-- Warehouse master capacity/profile fields used by the warehouse module
-- (code, type, capacity mode/unit, warning threshold, enforcement).

ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "code" extensions.citext;
ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "warehouseType" extensions.citext DEFAULT 'MAIN';
ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "capacityUnit" extensions.citext DEFAULT 'UNITS';
ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "capacityMode" extensions.citext DEFAULT 'QUANTITY';
ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "warningThreshold" integer DEFAULT 80;
ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS "enforcement" extensions.citext DEFAULT 'WARN';

CREATE INDEX IF NOT EXISTS "idx_warehouses_project" ON warehouses ("projectId");
