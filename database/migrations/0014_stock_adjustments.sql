-- Migration 0014: stock adjustment / scrap documents.
-- Every line posts through services/stockService.ts; this table stores the
-- document header and line metadata (reason, bucket, quantity delta).

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id             VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId      VARCHAR(64) NOT NULL,
  docNo          VARCHAR(30) NOT NULL,
  adjustmentType VARCHAR(20) NOT NULL DEFAULT 'ADJUSTMENT',
  reason         VARCHAR(500) NOT NULL,
  notes          TEXT NULL,
  status         VARCHAR(20) NOT NULL DEFAULT 'POSTED',
  createdBy      VARCHAR(64) NULL,
  createdByName  VARCHAR(255) NULL,
  createdAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_adj_doc (companyId, docNo),
  KEY idx_adj_type (companyId, adjustmentType),
  CONSTRAINT fk_adj_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_adjustment_items (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  adjustmentId  VARCHAR(64) NOT NULL,
  productId     VARCHAR(64) NOT NULL,
  warehouseId   VARCHAR(64) NOT NULL,
  bucket        VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
  qtyDelta      DECIMAL(18,4) NOT NULL,
  KEY idx_adj_items (adjustmentId),
  CONSTRAINT fk_adj_item_adj FOREIGN KEY (adjustmentId) REFERENCES stock_adjustments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
