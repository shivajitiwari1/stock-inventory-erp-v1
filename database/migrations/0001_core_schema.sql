-- Migration 0001: core schema (13 existing ERP tables) for MariaDB/MySQL InnoDB
-- Ported from the legacy SQLite/PostgreSQL style schema; column names preserved.

CREATE TABLE IF NOT EXISTS schema_migrations (
  id          VARCHAR(100) NOT NULL PRIMARY KEY,
  checksum    VARCHAR(64)  NOT NULL,
  appliedAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS products (
  id            VARCHAR(64)  NOT NULL PRIMARY KEY,
  name          VARCHAR(255) NOT NULL,
  sku           VARCHAR(100) NOT NULL,
  category      VARCHAR(100) NOT NULL DEFAULT '',
  description   TEXT NULL,
  unitType      VARCHAR(20)  DEFAULT 'PCS',
  price         DOUBLE       DEFAULT 0,
  image         TEXT NULL,
  minQuantity   INT          DEFAULT 0,
  supplierId    VARCHAR(64)  DEFAULT '',
  supplierName  VARCHAR(255) DEFAULT '',
  createdAt     VARCHAR(40)  NOT NULL,
  updatedAt     VARCHAR(40)  NOT NULL,
  UNIQUE KEY uq_products_sku (sku),
  KEY idx_products_category (category),
  KEY idx_products_created (createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS warehouses (
  id           VARCHAR(64)  NOT NULL PRIMARY KEY,
  name         VARCHAR(255) NOT NULL,
  location     VARCHAR(255) NULL,
  address      TEXT NULL,
  manager      VARCHAR(255) NULL,
  capacity     INT          DEFAULT 0,
  currentUsage INT          DEFAULT 0,
  status       VARCHAR(20)  DEFAULT 'ACTIVE',
  createdAt    VARCHAR(40)  NOT NULL,
  updatedAt    VARCHAR(40)  NOT NULL,
  KEY idx_warehouses_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inventory (
  id                VARCHAR(64) NOT NULL PRIMARY KEY,
  productId         VARCHAR(64) NOT NULL,
  warehouseId       VARCHAR(64) NOT NULL,
  totalQuantity     INT DEFAULT 0,
  availableQuantity INT DEFAULT 0,
  reservedQuantity  INT DEFAULT 0,
  damagedQuantity   INT DEFAULT 0,
  lostQuantity      INT DEFAULT 0,
  lastUpdated       VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_inventory_product_wh (productId, warehouseId),
  KEY idx_inventory_warehouse (warehouseId),
  CONSTRAINT fk_inventory_product   FOREIGN KEY (productId)   REFERENCES products(id)   ON DELETE CASCADE,
  CONSTRAINT fk_inventory_warehouse FOREIGN KEY (warehouseId) REFERENCES warehouses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS suppliers (
  id        VARCHAR(64)  NOT NULL PRIMARY KEY,
  name      VARCHAR(255) NOT NULL,
  email     VARCHAR(255) NULL,
  phone     VARCHAR(50)  NULL,
  address   TEXT NULL,
  city      VARCHAR(100) NULL,
  country   VARCHAR(100) NULL,
  status    VARCHAR(20)  DEFAULT 'ACTIVE',
  createdAt VARCHAR(40)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contractors (
  id        VARCHAR(64)  NOT NULL PRIMARY KEY,
  name      VARCHAR(255) NOT NULL,
  phone     VARCHAR(50)  NULL,
  role      VARCHAR(100) NULL,
  company   VARCHAR(255) NULL,
  createdAt VARCHAR(40)  NOT NULL,
  updatedAt VARCHAR(40)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_transfers (
  id              VARCHAR(64)  NOT NULL PRIMARY KEY,
  fromWarehouseId VARCHAR(64)  NOT NULL,
  toWarehouseId   VARCHAR(64)  NOT NULL,
  productId       VARCHAR(64)  DEFAULT '',
  productName     VARCHAR(255) NOT NULL,
  quantity        INT          NOT NULL,
  status          VARCHAR(20)  DEFAULT 'PENDING',
  date            VARCHAR(40)  NOT NULL,
  KEY idx_transfers_from (fromWarehouseId),
  KEY idx_transfers_to (toWarehouseId),
  CONSTRAINT fk_transfers_from FOREIGN KEY (fromWarehouseId) REFERENCES warehouses(id),
  CONSTRAINT fk_transfers_to   FOREIGN KEY (toWarehouseId)   REFERENCES warehouses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_issues (
  id             VARCHAR(64)  NOT NULL PRIMARY KEY,
  productId      VARCHAR(64)  NOT NULL,
  productName    VARCHAR(255) NOT NULL,
  unit           VARCHAR(20)  DEFAULT 'PCS',
  warehouseId    VARCHAR(64)  NOT NULL,
  contractorId   VARCHAR(64)  NOT NULL,
  contractorName VARCHAR(255) NOT NULL,
  quantity       INT          NOT NULL,
  returnedQty    INT          DEFAULT 0,
  purpose        TEXT NULL,
  issuedBy       VARCHAR(255) NULL,
  status         VARCHAR(20)  DEFAULT 'Issued',
  notes          TEXT NULL,
  issueDate      VARCHAR(40)  NOT NULL,
  createdAt      VARCHAR(40)  NOT NULL,
  updatedAt      VARCHAR(40)  NOT NULL,
  KEY idx_issues_product (productId),
  KEY idx_issues_warehouse (warehouseId),
  KEY idx_issues_contractor (contractorId),
  CONSTRAINT fk_issues_product    FOREIGN KEY (productId)    REFERENCES products(id),
  CONSTRAINT fk_issues_warehouse  FOREIGN KEY (warehouseId)  REFERENCES warehouses(id),
  CONSTRAINT fk_issues_contractor FOREIGN KEY (contractorId) REFERENCES contractors(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_movements (
  id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  productId   VARCHAR(64)  NOT NULL,
  warehouseId VARCHAR(64)  NOT NULL,
  type        VARCHAR(30)  NOT NULL,
  quantity    INT          NOT NULL,
  reason      VARCHAR(255) NULL,
  reference   VARCHAR(255) NULL,
  performedBy VARCHAR(255) NULL,
  notes       TEXT NULL,
  createdAt   VARCHAR(40)  NOT NULL,
  KEY idx_movements_product (productId),
  KEY idx_movements_warehouse (warehouseId),
  KEY idx_movements_created (createdAt),
  CONSTRAINT fk_movements_product   FOREIGN KEY (productId)   REFERENCES products(id)   ON DELETE CASCADE,
  CONSTRAINT fk_movements_warehouse FOREIGN KEY (warehouseId) REFERENCES warehouses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS supply_receipts (
  id             VARCHAR(64)  NOT NULL PRIMARY KEY,
  supplierId     VARCHAR(64)  NOT NULL,
  supplierName   VARCHAR(255) NOT NULL,
  warehouseId    VARCHAR(64)  NOT NULL,
  warehouseName  VARCHAR(255) NOT NULL,
  dateTime       VARCHAR(40)  NOT NULL,
  verifiedBy     VARCHAR(255) NULL,
  totalAmount    DOUBLE       DEFAULT 0,
  gatePassNumber VARCHAR(100) NULL,
  items          LONGTEXT     DEFAULT '[]',
  receiptFile    TEXT NULL,
  createdAt      VARCHAR(40)  NOT NULL,
  KEY idx_receipts_supplier (supplierId),
  KEY idx_receipts_warehouse (warehouseId),
  CONSTRAINT fk_receipts_supplier  FOREIGN KEY (supplierId)  REFERENCES suppliers(id),
  CONSTRAINT fk_receipts_warehouse FOREIGN KEY (warehouseId) REFERENCES warehouses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id                 VARCHAR(64)  NOT NULL PRIMARY KEY,
  name               VARCHAR(255) NOT NULL,
  email              VARCHAR(255) NOT NULL,
  password           VARCHAR(255) NOT NULL,
  role               VARCHAR(50)  DEFAULT 'INVENTORY_MANAGER',
  status             VARCHAR(20)  DEFAULT 'ACTIVE',
  permissions        LONGTEXT NULL,
  mustChangePassword TINYINT(1)   NOT NULL DEFAULT 0,
  createdAt          VARCHAR(40)  NOT NULL,
  lastLogin          VARCHAR(40) NULL,
  updatedAt          VARCHAR(40)  NOT NULL,
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  `key`       VARCHAR(100) NOT NULL,
  description TEXT NULL,
  isSystem    INT DEFAULT 0,
  isAdmin     INT DEFAULT 0,
  permissions LONGTEXT DEFAULT '{}',
  createdAt   VARCHAR(40) NOT NULL,
  updatedAt   VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_roles_key (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id             VARCHAR(64)  NOT NULL PRIMARY KEY,
  type           VARCHAR(50)  NOT NULL,
  title          VARCHAR(255) NOT NULL,
  message        TEXT NOT NULL,
  targetUserId   VARCHAR(64) NULL,
  targetUserName VARCHAR(255) NULL,
  createdByName  VARCHAR(255) NULL,
  dismissedBy    LONGTEXT DEFAULT '[]',
  createdAt      VARCHAR(40) NOT NULL,
  KEY idx_notifications_target (targetUserId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id         VARCHAR(64) NOT NULL PRIMARY KEY,
  action     VARCHAR(30) NOT NULL,
  entityType VARCHAR(50) NULL,
  entityId   VARCHAR(64) NULL,
  userId     VARCHAR(64) NULL,
  userName   VARCHAR(255) NULL,
  changes    LONGTEXT NULL,
  timestamp  VARCHAR(40) NOT NULL,
  ipAddress  VARCHAR(64) NULL,
  details    TEXT NULL,
  KEY idx_audit_timestamp (timestamp),
  KEY idx_audit_entity (entityType, entityId),
  KEY idx_audit_user (userId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
