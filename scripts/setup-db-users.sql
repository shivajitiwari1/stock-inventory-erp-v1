CREATE DATABASE IF NOT EXISTS `stock_inventory_erp` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'erp_migrator'@'localhost' IDENTIFIED BY 'jOjw7MF3odXR_zmuQm9je6xTq4ayd4ef';
GRANT ALL PRIVILEGES ON `stock_inventory_erp`.* TO 'erp_migrator'@'localhost';
CREATE USER IF NOT EXISTS 'erp_app'@'localhost' IDENTIFIED BY 'kNGto-vedVdf4fDnAAGZBlVyNjCBoEXc';
GRANT ALL PRIVILEGES ON `stock_inventory_erp`.* TO 'erp_app'@'localhost';
CREATE USER IF NOT EXISTS 'erp_backup'@'localhost' IDENTIFIED BY 'yEOyDQzy4RRhT87Pmx_GFbC70l-7doT4';
GRANT SELECT, LOCK TABLES, SHOW VIEW ON `stock_inventory_erp`.* TO 'erp_backup'@'localhost';
FLUSH PRIVILEGES;