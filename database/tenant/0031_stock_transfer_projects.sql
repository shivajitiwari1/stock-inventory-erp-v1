-- Stock transfer project attribution + workflow metadata (additive).

ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "fromProjectId" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "toProjectId" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "transferType" extensions.citext DEFAULT 'INTERNAL' NOT NULL;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "unit" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "receivedQty" integer DEFAULT 0 NOT NULL;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "expectedReceiptDate" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "reason" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "remarks" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "requestedBy" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "approvedBy" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "dispatchedAt" timestamp(0) without time zone;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "receivedAt" timestamp(0) without time zone;

CREATE INDEX IF NOT EXISTS "idx_stock_transfers_from_project" ON stock_transfers ("fromProjectId");
CREATE INDEX IF NOT EXISTS "idx_stock_transfers_to_project" ON stock_transfers ("toProjectId");
CREATE INDEX IF NOT EXISTS "idx_stock_transfers_status" ON stock_transfers ("status");
