-- Corrective additive migration: ensure the gate-entry attachment FK exists
-- in each tenant schema. Earlier 0026 checked the constraint name globally,
-- so schemas provisioned after the first one could skip the FK.
DO $$ BEGIN
  IF to_regclass('gate_entry_attachments') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'fk_gate_entry_attach_entry'
         AND conrelid = to_regclass('gate_entry_attachments')
     ) THEN
    ALTER TABLE "gate_entry_attachments" ADD CONSTRAINT "fk_gate_entry_attach_entry"
      FOREIGN KEY ("gateEntryId") REFERENCES "gate_entries" ("id") ON DELETE CASCADE ON UPDATE RESTRICT;
  END IF;
END $$;
