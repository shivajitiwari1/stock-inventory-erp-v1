-- Migration 0013: RFQ (Request for Quotation), supplier quotations and comparison.
-- No stock impact anywhere in this chain.

CREATE TABLE IF NOT EXISTS rfqs (
  id              VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId       VARCHAR(64) NOT NULL,
  docNo           VARCHAR(30) NOT NULL,
  prId            VARCHAR(64) NULL,
  title           VARCHAR(200) NULL,
  requiredDate    DATE NULL,
  dueDate         DATE NULL,
  terms           TEXT NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  createdBy       VARCHAR(64) NULL,
  createdByName   VARCHAR(255) NULL,
  approvedBy      VARCHAR(64) NULL,
  approvedAt      DATETIME NULL,
  createdAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_rfq_doc (companyId, docNo),
  KEY idx_rfq_status (companyId, status),
  CONSTRAINT fk_rfq_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rfq_items (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  rfqId       VARCHAR(64) NOT NULL,
  productId   VARCHAR(64) NOT NULL,
  productName VARCHAR(255) NOT NULL,
  unit        VARCHAR(20) NULL DEFAULT 'PCS',
  quantity    DECIMAL(18,4) NOT NULL,
  remarks     VARCHAR(500) NULL,
  KEY idx_rfq_items (rfqId),
  CONSTRAINT fk_rfq_item_rfq FOREIGN KEY (rfqId) REFERENCES rfqs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS supplier_quotations (
  id              VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId       VARCHAR(64) NOT NULL,
  docNo           VARCHAR(30) NOT NULL,
  rfqId           VARCHAR(64) NULL,
  supplierId      VARCHAR(64) NULL,
  supplierName    VARCHAR(255) NULL,
  quotationDate   DATE NULL,
  validUntil      DATE NULL,
  terms           TEXT NULL,
  totalAmount     DECIMAL(18,4) NOT NULL DEFAULT 0,
  status          VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  createdBy       VARCHAR(64) NULL,
  createdByName   VARCHAR(255) NULL,
  createdAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_quote_doc (companyId, docNo),
  KEY idx_quote_rfq (rfqId),
  KEY idx_quote_status (companyId, status),
  CONSTRAINT fk_quote_company FOREIGN KEY (companyId) REFERENCES companies(id),
  CONSTRAINT fk_quote_rfq FOREIGN KEY (rfqId) REFERENCES rfqs(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quotation_items (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  quotationId VARCHAR(64) NOT NULL,
  rfqItemId   VARCHAR(64) NULL,
  productId   VARCHAR(64) NOT NULL,
  productName VARCHAR(255) NOT NULL,
  unit        VARCHAR(20) NULL DEFAULT 'PCS',
  quantity    DECIMAL(18,4) NOT NULL,
  rate        DECIMAL(18,4) NOT NULL DEFAULT 0,
  taxPercent  DECIMAL(8,4) NULL,
  amount      DECIMAL(18,4) NOT NULL DEFAULT 0,
  KEY idx_quote_items (quotationId),
  CONSTRAINT fk_quote_item_quote FOREIGN KEY (quotationId) REFERENCES supplier_quotations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
