-- Migration for MRN (Material Received Note) tables
CREATE TABLE IF NOT EXISTS mrn_receipts (
  id            VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64)  NOT NULL,
  docNo         VARCHAR(30)  NOT NULL,
  poId          VARCHAR(64)  NULL,
  supplierId    VARCHAR(64)  NULL,
  supplierName  VARCHAR(255) NULL,
  warehouseId   VARCHAR(64)  NOT NULL,
  projectSite   VARCHAR(100) NULL,
  gateEntryNo   VARCHAR(50)  NULL,
  challanNo     VARCHAR(50)  NULL,
  billNo        VARCHAR(50)  NULL,
  vehicleNo     VARCHAR(50)  NULL,
  receivedBy    VARCHAR(255) NULL,
  inspectedBy   VARCHAR(255) NULL,
  receiptDate   DATE         NULL,
  mrnDate       DATE         NULL,
  billDate      DATE         NULL,
  storeEntryNo  VARCHAR(50)  NULL,
  projectName   VARCHAR(150) NULL,
  projectAddress TEXT        NULL,
  status        VARCHAR(20)  NOT NULL DEFAULT 'DRAFT',
  remarks       TEXT         NULL,
  createdBy     VARCHAR(64)  NOT NULL,
  postedBy      VARCHAR(64)  NULL,
  postedAt      DATETIME     NULL,
  createdAt     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_mrn_docno (companyId, docNo),
  KEY idx_mrn_company (companyId),
  KEY idx_mrn_status (status),
  KEY idx_mrn_po (poId),
  KEY idx_mrn_supplier (supplierId),
  KEY idx_mrn_warehouse (warehouseId),
  KEY idx_mrn_created (createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mrn_items (
  id               VARCHAR(64)  NOT NULL PRIMARY KEY,
  mrnId            VARCHAR(64)  NOT NULL,
  poItemId         VARCHAR(64)  NULL,
  productId        VARCHAR(64)  NOT NULL,
  productName      VARCHAR(255) NOT NULL,
  unit             VARCHAR(20)  DEFAULT 'PCS',
  orderedQty       INT          DEFAULT 0,
  previousReceivedQty INT       DEFAULT 0,
  receivedQty      INT          NOT NULL,
  acceptedQty      INT          DEFAULT 0,
  rejectedQty      INT          DEFAULT 0,
  damagedQty       INT          DEFAULT 0,
  rate             DOUBLE       DEFAULT 0,
  qualityStatus    VARCHAR(20)  DEFAULT 'PENDING',
  createdAt        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_mrn_items_mrn (mrnId),
  KEY idx_mrn_items_product (productId),
  KEY idx_mrn_items_poitem (poItemId),
  CONSTRAINT fk_mrn_items_mrn FOREIGN KEY (mrnId) REFERENCES mrn_receipts(id) ON DELETE CASCADE,
  CONSTRAINT fk_mrn_items_product FOREIGN KEY (productId) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mrn_documents (
  id             VARCHAR(64)  NOT NULL PRIMARY KEY,
  mrnId          VARCHAR(64)  NOT NULL,
  fileName       VARCHAR(255) NOT NULL,
  filePath       VARCHAR(500) NOT NULL,
  fileSize       INT          NOT NULL,
  mimeType       VARCHAR(100) NOT NULL,
  uploadedBy     VARCHAR(64)  NOT NULL,
  uploadedAt     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_mrn_doc_mrn (mrnId),
  CONSTRAINT fk_mrn_doc_mrn FOREIGN KEY (mrnId) REFERENCES mrn_receipts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add MRN document type to document_sequences if not exists
INSERT IGNORE INTO document_sequences (id, companyId, docType, fiscalYear, prefix, nextNumber, width)
SELECT CONCAT('seq_', c.id, '_MRN_', fy.fy), c.id, 'MRN', fy.fy, 'MRN-', 1, 5
FROM companies c
CROSS JOIN (SELECT '2026-2027' AS fy) fy
WHERE c.status IN ('ACTIVE', 'SUSPENDED');