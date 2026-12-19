-- Migration 0006: columns referenced by existing UI code that were missing locally
ALTER TABLE warehouses ADD COLUMN archivedAt VARCHAR(40) NULL;
