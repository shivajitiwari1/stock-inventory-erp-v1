-- Migration 0007: master data - categories (hierarchical) and units of measurement

CREATE TABLE IF NOT EXISTS categories (
  id        VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId VARCHAR(64)  NOT NULL,
  name      VARCHAR(150) NOT NULL,
  parentId  VARCHAR(64)  NULL,
  status    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_category_company_name (companyId, name),
  KEY idx_category_parent (parentId),
  CONSTRAINT fk_category_company FOREIGN KEY (companyId) REFERENCES companies(id),
  CONSTRAINT fk_category_parent  FOREIGN KEY (parentId)  REFERENCES categories(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS uoms (
  id           VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId    VARCHAR(64)  NOT NULL,
  code         VARCHAR(20)  NOT NULL,
  name         VARCHAR(100) NOT NULL,
  baseUomId    VARCHAR(64)  NULL,
  conversion   DECIMAL(18,6) NULL,
  status       VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_uom_company_code (companyId, code),
  CONSTRAINT fk_uom_company FOREIGN KEY (companyId) REFERENCES companies(id),
  CONSTRAINT fk_uom_base    FOREIGN KEY (baseUomId) REFERENCES uoms(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
