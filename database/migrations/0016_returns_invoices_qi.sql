-- Migration 0016: purchase returns, supplier invoices and quality inspections.
-- Purchase returns deduct stock through services/stockService.ts; invoices and
-- inspections never change stock.

ALTER TABLE grn_items
  ADD COLUMN returnedQty DECIMAL(18,4) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS purchase_returns (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64) NOT NULL,
  docNo         VARCHAR(30) NOT NULL,
  poId          VARCHAR(64) NULL,
  grnId         VARCHAR(64) NULL,
  supplierId    VARCHAR(64) NULL,
  supplierName  VARCHAR(255) NULL,
  reason        VARCHAR(500) NOT NULL,
  status        VARCHAR(20) NOT NULL DEFAULT 'POSTED',
  createdBy     VARCHAR(64) NULL,
  createdByName VARCHAR(255) NULL,
  createdAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_prtn_doc (companyId, docNo),
  KEY idx_prtn_grn (grnId),
  CONSTRAINT fk_prtn_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchase_return_items (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  returnId    VARCHAR(64) NOT NULL,
  grnItemId   VARCHAR(64) NULL,
  productId   VARCHAR(64) NOT NULL,
  warehouseId VARCHAR(64) NOT NULL,
  unit        VARCHAR(20) NULL DEFAULT 'PCS',
  quantity    DECIMAL(18,4) NOT NULL,
  rate        DECIMAL(18,4) NULL,
  KEY idx_prtn_items (returnId),
  CONSTRAINT fk_prtn_item_ret FOREIGN KEY (returnId) REFERENCES purchase_returns(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS supplier_invoices (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64) NOT NULL,
  docNo         VARCHAR(30) NOT NULL,
  supplierId    VARCHAR(64) NULL,
  supplierName  VARCHAR(255) NULL,
  invoiceNo     VARCHAR(100) NULL,
  invoiceDate   DATE NULL,
  dueDate       DATE NULL,
  poId          VARCHAR(64) NULL,
  grnId         VARCHAR(64) NULL,
  subtotal      DECIMAL(18,4) NOT NULL DEFAULT 0,
  taxAmount     DECIMAL(18,4) NOT NULL DEFAULT 0,
  totalAmount   DECIMAL(18,4) NOT NULL DEFAULT 0,
  status        VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  paymentRef    VARCHAR(100) NULL,
  matchSummary  TEXT NULL,
  remarks       VARCHAR(500) NULL,
  createdBy     VARCHAR(64) NULL,
  createdByName VARCHAR(255) NULL,
  createdAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_sinv_doc (companyId, docNo),
  KEY idx_sinv_supplier (supplierId),
  KEY idx_sinv_status (companyId, status),
  CONSTRAINT fk_sinv_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS supplier_invoice_items (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  invoiceId   VARCHAR(64) NOT NULL,
  productId   VARCHAR(64) NOT NULL,
  productName VARCHAR(255) NOT NULL,
  unit        VARCHAR(20) NULL DEFAULT 'PCS',
  quantity    DECIMAL(18,4) NOT NULL,
  rate        DECIMAL(18,4) NOT NULL DEFAULT 0,
  taxPercent  DECIMAL(8,4) NULL,
  amount      DECIMAL(18,4) NOT NULL DEFAULT 0,
  KEY idx_sinv_items (invoiceId),
  CONSTRAINT fk_sinv_item_inv FOREIGN KEY (invoiceId) REFERENCES supplier_invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quality_inspections (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64) NOT NULL,
  docNo         VARCHAR(30) NOT NULL,
  grnId         VARCHAR(64) NOT NULL,
  status        VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  inspectorId   VARCHAR(64) NULL,
  inspectorName VARCHAR(255) NULL,
  inspectedAt   DATETIME NULL,
  approvedBy    VARCHAR(64) NULL,
  approvedAt    DATETIME NULL,
  remarks       VARCHAR(500) NULL,
  createdBy     VARCHAR(64) NULL,
  createdByName VARCHAR(255) NULL,
  createdAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_qi_doc (companyId, docNo),
  KEY idx_qi_grn (grnId),
  CONSTRAINT fk_qi_company FOREIGN KEY (companyId) REFERENCES companies(id),
  CONSTRAINT fk_qi_grn FOREIGN KEY (grnId) REFERENCES grn_receipts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quality_inspection_items (
  id           VARCHAR(64) NOT NULL PRIMARY KEY,
  inspectionId VARCHAR(64) NOT NULL,
  grnItemId    VARCHAR(64) NOT NULL,
  productId    VARCHAR(64) NOT NULL,
  sampleQty    DECIMAL(18,4) NULL,
  acceptedQty  DECIMAL(18,4) NOT NULL DEFAULT 0,
  rejectedQty  DECIMAL(18,4) NOT NULL DEFAULT 0,
  damagedQty   DECIMAL(18,4) NOT NULL DEFAULT 0,
  result       VARCHAR(20) NULL,
  remarks      VARCHAR(500) NULL,
  KEY idx_qi_items (inspectionId),
  CONSTRAINT fk_qi_item_qi FOREIGN KEY (inspectionId) REFERENCES quality_inspections(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
