-- Local MySQL bootstrap template (legacy ERP scripts).
-- Do NOT put real credentials in this file.
-- Run through the environment-aware runner instead:
--   node scripts/setup-db-users.mjs
--   scripts\create-users.bat
-- Passwords are substituted at runtime from DB_MIGRATE_PASSWORD, DB_PASSWORD
-- and DB_BACKUP_PASSWORD (environment or gitignored local .env files).
CREATE DATABASE IF NOT EXISTS `stock_inventory_erp` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'erp_migrator'@'localhost' IDENTIFIED BY {{DB_MIGRATE_PASSWORD}};
GRANT ALL PRIVILEGES ON `stock_inventory_erp`.* TO 'erp_migrator'@'localhost';
CREATE USER IF NOT EXISTS 'erp_app'@'localhost' IDENTIFIED BY {{DB_PASSWORD}};
GRANT ALL PRIVILEGES ON `stock_inventory_erp`.* TO 'erp_app'@'localhost';
CREATE USER IF NOT EXISTS 'erp_backup'@'localhost' IDENTIFIED BY {{DB_BACKUP_PASSWORD}};
GRANT SELECT, LOCK TABLES, SHOW VIEW ON `stock_inventory_erp`.* TO 'erp_backup'@'localhost';
FLUSH PRIVILEGES;
