-- Migration 0008: Purchase Requisition (PR) with MREQ shortage sources

CREATE TABLE IF NOT EXISTS purchase_requisitions (
  id              VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId       VARCHAR(64) NOT NULL,
  docNo           VARCHAR(30) NOT NULL,
  requestedBy     VARCHAR(64) NULL,
  requestedByName VARCHAR(255) NULL,
  projectSite     VARCHAR(100) NULL,
  department      VARCHAR(100) NULL,
  requiredDate    DATE NULL,
  priority        VARCHAR(10) NOT NULL DEFAULT 'NORMAL',
  purpose         TEXT NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  version         INT NOT NULL DEFAULT 1,
  approvedBy      VARCHAR(64) NULL,
  approvedAt      DATETIME NULL,
  createdAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pr_doc (companyId, docNo),
  KEY idx_pr_status (companyId, status),
  CONSTRAINT fk_pr_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchase_requisition_items (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  prId          VARCHAR(64) NOT NULL,
  productId     VARCHAR(64) NOT NULL,
  productName   VARCHAR(255) NOT NULL,
  unit          VARCHAR(20) DEFAULT 'PCS',
  requestedQty  DECIMAL(18,4) NOT NULL,
  approvedQty   DECIMAL(18,4) NOT NULL DEFAULT 0,
  orderedQty    DECIMAL(18,4) NOT NULL DEFAULT 0,
  estimatedRate DECIMAL(18,4) NULL,
  mreqId        VARCHAR(64) NULL,
  mreqItemId    VARCHAR(64) NULL,
  KEY idx_pr_items (prId),
  KEY idx_pr_items_product (productId),
  CONSTRAINT fk_pr_item_pr FOREIGN KEY (prId) REFERENCES purchase_requisitions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
