-- Project references on operational documents (additive, non-destructive).
-- projectId stays NULL for historical rows: they are reconciled deliberately,
-- never assigned arbitrarily. projectSite free text is preserved.

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'purchase_orders', 'grn_receipts', 'supplier_invoices', 'mreq_requests',
    'purchase_requisitions', 'gate_entries', 'stock_issues', 'reservations', 'supply_receipts'
  ]
  LOOP
    IF to_regclass(t) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS "projectId" extensions.citext', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I ("projectId")', 'idx_' || t || '_project', t);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_' || t || '_project') THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY ("projectId") REFERENCES projects(id) ON DELETE SET NULL', t, 'fk_' || t || '_project');
    END IF;
  END LOOP;
END $$;
