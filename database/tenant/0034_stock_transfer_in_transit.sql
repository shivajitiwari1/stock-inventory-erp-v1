-- In-transit stock for stock transfers: dispatch/receipt/reversal metadata (additive).

ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "dispatchedBy" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "receivedBy" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "reversedAt" timestamp(0) without time zone;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "reversedBy" extensions.citext;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS "reversalReason" extensions.citext;

CREATE INDEX IF NOT EXISTS "idx_stock_transfers_company_status" ON stock_transfers ("companyId", "status");
