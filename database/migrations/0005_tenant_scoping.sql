-- Migration 0005: company ownership for legacy business tables.
-- Existing rows are backfilled with the single verified company (the only
-- company present in this local database at migration time).

ALTER TABLE products
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_products_company (companyId),
  ADD CONSTRAINT fk_products_company FOREIGN KEY (companyId) REFERENCES companies(id);
ALTER TABLE products DROP INDEX uq_products_sku, ADD UNIQUE KEY uq_products_company_sku (companyId, sku);

ALTER TABLE warehouses
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_warehouses_company (companyId),
  ADD CONSTRAINT fk_warehouses_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE inventory
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_inventory_company (companyId),
  ADD CONSTRAINT fk_inventory_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE suppliers
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_suppliers_company (companyId),
  ADD CONSTRAINT fk_suppliers_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE contractors
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_contractors_company (companyId),
  ADD CONSTRAINT fk_contractors_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE stock_transfers
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_transfers_company (companyId),
  ADD CONSTRAINT fk_transfers_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE stock_issues
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_issues_company (companyId),
  ADD CONSTRAINT fk_issues_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE stock_movements
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_movements_company (companyId),
  ADD CONSTRAINT fk_movements_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE supply_receipts
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_receipts_company (companyId),
  ADD CONSTRAINT fk_receipts_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE users
  ADD COLUMN companyId VARCHAR(64) NULL,
  ADD KEY idx_users_company (companyId),
  ADD CONSTRAINT fk_users_company FOREIGN KEY (companyId) REFERENCES companies(id);

UPDATE users u
JOIN company_memberships m ON m.userId = u.id AND m.status = 'ACTIVE'
SET u.companyId = m.companyId
WHERE u.companyId IS NULL;

ALTER TABLE roles
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_roles_company (companyId),
  ADD CONSTRAINT fk_roles_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE notifications
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_notifications_company (companyId),
  ADD CONSTRAINT fk_notifications_company FOREIGN KEY (companyId) REFERENCES companies(id);

ALTER TABLE audit_logs
  ADD COLUMN companyId VARCHAR(64) NOT NULL DEFAULT 'company_medhavya',
  ADD KEY idx_audit_company (companyId),
  ADD CONSTRAINT fk_audit_company FOREIGN KEY (companyId) REFERENCES companies(id);
