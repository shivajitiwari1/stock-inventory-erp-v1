-- Migration 0015: stock reservations, material return notes (MRTN) and
-- physical stock verification counts. All stock effects post through
-- services/stockService.ts.

CREATE TABLE IF NOT EXISTS stock_reservations (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64) NOT NULL,
  docNo         VARCHAR(30) NOT NULL,
  referenceType VARCHAR(30) NULL,
  referenceId   VARCHAR(64) NULL,
  referenceNo   VARCHAR(100) NULL,
  projectSite   VARCHAR(100) NULL,
  expiresAt     DATETIME NULL,
  status        VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  remarks       VARCHAR(500) NULL,
  createdBy     VARCHAR(64) NULL,
  createdByName VARCHAR(255) NULL,
  createdAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_rsv_doc (companyId, docNo),
  KEY idx_rsv_status (companyId, status),
  CONSTRAINT fk_rsv_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_reservation_items (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  reservationId VARCHAR(64) NOT NULL,
  productId     VARCHAR(64) NOT NULL,
  warehouseId   VARCHAR(64) NOT NULL,
  quantity      DECIMAL(18,4) NOT NULL,
  releasedQty   DECIMAL(18,4) NOT NULL DEFAULT 0,
  KEY idx_rsv_items (reservationId),
  CONSTRAINT fk_rsv_item_rsv FOREIGN KEY (reservationId) REFERENCES stock_reservations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS material_returns (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64) NOT NULL,
  docNo         VARCHAR(30) NOT NULL,
  issueId       VARCHAR(64) NULL,
  projectSite   VARCHAR(100) NULL,
  returnedBy    VARCHAR(255) NULL,
  receivedBy    VARCHAR(255) NULL,
  returnDate    DATE NULL,
  status        VARCHAR(20) NOT NULL DEFAULT 'POSTED',
  remarks       VARCHAR(500) NULL,
  createdBy     VARCHAR(64) NULL,
  createdByName VARCHAR(255) NULL,
  createdAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_mrtn_doc (companyId, docNo),
  KEY idx_mrtn_issue (issueId),
  CONSTRAINT fk_mrtn_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS material_return_items (
  id             VARCHAR(64) NOT NULL PRIMARY KEY,
  returnId       VARCHAR(64) NOT NULL,
  productId      VARCHAR(64) NOT NULL,
  warehouseId    VARCHAR(64) NOT NULL,
  unit           VARCHAR(20) NULL DEFAULT 'PCS',
  quantity       DECIMAL(18,4) NOT NULL,
  conditionState VARCHAR(20) NOT NULL DEFAULT 'USABLE',
  remarks        VARCHAR(500) NULL,
  KEY idx_mrtn_items (returnId),
  CONSTRAINT fk_mrtn_item_ret FOREIGN KEY (returnId) REFERENCES material_returns(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_counts (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64) NOT NULL,
  docNo         VARCHAR(30) NOT NULL,
  warehouseId   VARCHAR(64) NOT NULL,
  countType     VARCHAR(20) NOT NULL DEFAULT 'CYCLE',
  status        VARCHAR(20) NOT NULL DEFAULT 'COUNTING',
  snapshotAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  countedBy     VARCHAR(64) NULL,
  approvedBy    VARCHAR(64) NULL,
  approvedAt    DATETIME NULL,
  remarks       VARCHAR(500) NULL,
  createdBy     VARCHAR(64) NULL,
  createdByName VARCHAR(255) NULL,
  createdAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_count_doc (companyId, docNo),
  KEY idx_count_status (companyId, status),
  CONSTRAINT fk_count_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_count_items (
  id         VARCHAR(64) NOT NULL PRIMARY KEY,
  countId    VARCHAR(64) NOT NULL,
  productId  VARCHAR(64) NOT NULL,
  warehouseId VARCHAR(64) NOT NULL,
  bucket     VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
  systemQty  DECIMAL(18,4) NOT NULL DEFAULT 0,
  countedQty DECIMAL(18,4) NULL,
  variance   DECIMAL(18,4) NULL,
  KEY idx_count_items (countId),
  CONSTRAINT fk_count_item_count FOREIGN KEY (countId) REFERENCES stock_counts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
