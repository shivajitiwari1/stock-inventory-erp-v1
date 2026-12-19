-- Migration 0010: drop TEXT column defaults for MySQL 8/TiDB compatibility.
-- (MariaDB 10.4 allowed them; the application always writes these values explicitly.)
ALTER TABLE notifications   MODIFY dismissedBy LONGTEXT NULL;
ALTER TABLE roles           MODIFY permissions LONGTEXT NULL;
ALTER TABLE supply_receipts MODIFY items LONGTEXT NULL;
