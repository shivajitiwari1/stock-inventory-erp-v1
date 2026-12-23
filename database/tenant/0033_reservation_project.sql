-- Project reference on stock reservations (additive).
ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS "projectId" extensions.citext;
CREATE INDEX IF NOT EXISTS "idx_stock_reservations_project" ON stock_reservations ("projectId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_stock_reservations_project') THEN
    ALTER TABLE stock_reservations ADD CONSTRAINT "fk_stock_reservations_project"
      FOREIGN KEY ("projectId") REFERENCES projects(id) ON DELETE SET NULL;
  END IF;
END $$;
