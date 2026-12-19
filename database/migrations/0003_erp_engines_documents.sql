-- Migration 0003: shared ERP engines (sequences, approvals, stock ledger,
-- idempotency) + MREQ, Purchase Order and GRN document tables.

CREATE TABLE IF NOT EXISTS document_sequences (
  id         VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId  VARCHAR(64) NOT NULL,
  docType    VARCHAR(10) NOT NULL,
  fiscalYear VARCHAR(9)  NOT NULL,
  prefix     VARCHAR(20) NOT NULL DEFAULT '',
  nextNumber INT NOT NULL DEFAULT 1,
  width      INT NOT NULL DEFAULT 5,
  updatedAt  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_seq (companyId, docType, fiscalYear),
  CONSTRAINT fk_seq_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id           VARCHAR(64)  NOT NULL PRIMARY KEY,
  scopeKey     VARCHAR(191) NOT NULL,
  payloadHash  CHAR(64)     NOT NULL,
  status       VARCHAR(20)  NOT NULL DEFAULT 'DONE',
  responseJson LONGTEXT     NULL,
  createdAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_idem_scope (scopeKey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only stock ledger: one row per bucket movement per event.
CREATE TABLE IF NOT EXISTS stock_ledger (
  id           VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId    VARCHAR(64) NOT NULL,
  productId    VARCHAR(64) NOT NULL,
  warehouseId  VARCHAR(64) NOT NULL,
  bucket       VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
  qtyDelta     DECIMAL(18,4) NOT NULL,
  unitCost     DECIMAL(18,4) NULL,
  sourceType   VARCHAR(30) NOT NULL,
  sourceId     VARCHAR(64) NOT NULL,
  sourceLineId VARCHAR(64) NULL,
  event        VARCHAR(20) NOT NULL DEFAULT 'POST',
  reversalOfId VARCHAR(64) NULL,
  actorId      VARCHAR(64) NULL,
  actorName    VARCHAR(255) NULL,
  createdAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ledger_product_wh (companyId, productId, warehouseId),
  KEY idx_ledger_source (sourceType, sourceId),
  CONSTRAINT fk_ledger_product   FOREIGN KEY (productId)   REFERENCES products(id),
  CONSTRAINT fk_ledger_warehouse FOREIGN KEY (warehouseId) REFERENCES warehouses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS approval_requests (
  id              VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId       VARCHAR(64) NOT NULL,
  docType         VARCHAR(20) NOT NULL,
  docId           VARCHAR(64) NOT NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  currentStep     INT NOT NULL DEFAULT 1,
  requestedBy     VARCHAR(64) NULL,
  requestedByName VARCHAR(255) NULL,
  snapshotJson    LONGTEXT NULL,
  createdAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decidedAt       DATETIME NULL,
  KEY idx_appr_doc (docType, docId),
  KEY idx_appr_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS approval_steps (
  id           VARCHAR(64) NOT NULL PRIMARY KEY,
  requestId    VARCHAR(64) NOT NULL,
  stepNo       INT NOT NULL,
  requiredRole VARCHAR(50) NOT NULL DEFAULT 'ADMIN',
  approverId   VARCHAR(64) NULL,
  approverName VARCHAR(255) NULL,
  decision     VARCHAR(20) NULL,
  comment      TEXT NULL,
  decidedAt    DATETIME NULL,
  UNIQUE KEY uq_step (requestId, stepNo),
  CONSTRAINT fk_step_request FOREIGN KEY (requestId) REFERENCES approval_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Material Requisition (MREQ) ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mreq_requests (
  id                VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId         VARCHAR(64) NOT NULL,
  docNo             VARCHAR(30) NOT NULL,
  requestorId       VARCHAR(64) NULL,
  requestorName     VARCHAR(255) NULL,
  projectSite       VARCHAR(100) NULL,
  department        VARCHAR(100) NULL,
  contractorId      VARCHAR(64) NULL,
  costCentre        VARCHAR(100) NULL,
  sourceWarehouseId VARCHAR(64) NULL,
  requiredDate      DATE NULL,
  priority          VARCHAR(10) NOT NULL DEFAULT 'NORMAL',
  purpose           TEXT NULL,
  status            VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  version           INT NOT NULL DEFAULT 1,
  approvedBy        VARCHAR(64) NULL,
  approvedAt        DATETIME NULL,
  createdAt         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_mreq_doc (companyId, docNo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mreq_items (
  id           VARCHAR(64) NOT NULL PRIMARY KEY,
  mreqId       VARCHAR(64) NOT NULL,
  productId    VARCHAR(64) NOT NULL,
  productName  VARCHAR(255) NOT NULL,
  unit         VARCHAR(20) DEFAULT 'PCS',
  requestedQty DECIMAL(18,4) NOT NULL,
  approvedQty  DECIMAL(18,4) NOT NULL DEFAULT 0,
  reservedQty  DECIMAL(18,4) NOT NULL DEFAULT 0,
  issuedQty    DECIMAL(18,4) NOT NULL DEFAULT 0,
  KEY idx_mreq_items (mreqId),
  CONSTRAINT fk_mreq_item_req FOREIGN KEY (mreqId) REFERENCES mreq_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Purchase Order (PO) ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS purchase_orders (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64) NOT NULL,
  docNo         VARCHAR(30) NOT NULL,
  supplierId    VARCHAR(64) NOT NULL,
  supplierName  VARCHAR(255) NOT NULL,
  warehouseId   VARCHAR(64) NULL,
  projectSite   VARCHAR(100) NULL,
  department    VARCHAR(100) NULL,
  orderDate     DATE NULL,
  expectedDate  DATE NULL,
  currency      VARCHAR(3) NOT NULL DEFAULT 'INR',
  paymentTerms  VARCHAR(255) NULL,
  deliveryTerms VARCHAR(255) NULL,
  status        VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  version       INT NOT NULL DEFAULT 1,
  createdBy     VARCHAR(64) NULL,
  approvedBy    VARCHAR(64) NULL,
  approvedAt    DATETIME NULL,
  remarks       TEXT NULL,
  createdAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_po_doc (companyId, docNo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id             VARCHAR(64) NOT NULL PRIMARY KEY,
  poId           VARCHAR(64) NOT NULL,
  productId      VARCHAR(64) NOT NULL,
  productName    VARCHAR(255) NOT NULL,
  hsn            VARCHAR(20) NULL,
  unit           VARCHAR(20) DEFAULT 'PCS',
  orderedQty     DECIMAL(18,4) NOT NULL,
  rate           DECIMAL(18,4) NOT NULL DEFAULT 0,
  taxPercent     DECIMAL(10,4) NOT NULL DEFAULT 0,
  receivedQty    DECIMAL(18,4) NOT NULL DEFAULT 0,
  acceptedQty    DECIMAL(18,4) NOT NULL DEFAULT 0,
  rejectedQty    DECIMAL(18,4) NOT NULL DEFAULT 0,
  returnedQty    DECIMAL(18,4) NOT NULL DEFAULT 0,
  KEY idx_po_items (poId),
  CONSTRAINT fk_po_item_po FOREIGN KEY (poId) REFERENCES purchase_orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Goods Receipt Note (GRN) ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS grn_receipts (
  id            VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId     VARCHAR(64) NOT NULL,
  docNo         VARCHAR(30) NOT NULL,
  poId          VARCHAR(64) NULL,
  supplierId    VARCHAR(64) NULL,
  supplierName  VARCHAR(255) NULL,
  warehouseId   VARCHAR(64) NOT NULL,
  projectSite   VARCHAR(100) NULL,
  gateEntryNo   VARCHAR(50) NULL,
  challanNo     VARCHAR(50) NULL,
  billNo        VARCHAR(50) NULL,
  vehicleNo     VARCHAR(50) NULL,
  receivedBy    VARCHAR(255) NULL,
  inspectedBy   VARCHAR(255) NULL,
  receiptDate   DATE NULL,
  status        VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  remarks       TEXT NULL,
  createdBy     VARCHAR(64) NULL,
  postedBy      VARCHAR(64) NULL,
  postedAt      DATETIME NULL,
  createdAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_grn_doc (companyId, docNo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS grn_items (
  id                 VARCHAR(64) NOT NULL PRIMARY KEY,
  grnId              VARCHAR(64) NOT NULL,
  poItemId           VARCHAR(64) NULL,
  productId          VARCHAR(64) NOT NULL,
  productName        VARCHAR(255) NOT NULL,
  unit               VARCHAR(20) DEFAULT 'PCS',
  orderedQty         DECIMAL(18,4) NOT NULL DEFAULT 0,
  previousReceivedQty DECIMAL(18,4) NOT NULL DEFAULT 0,
  receivedQty        DECIMAL(18,4) NOT NULL DEFAULT 0,
  acceptedQty        DECIMAL(18,4) NOT NULL DEFAULT 0,
  rejectedQty        DECIMAL(18,4) NOT NULL DEFAULT 0,
  damagedQty         DECIMAL(18,4) NOT NULL DEFAULT 0,
  quarantineQty      DECIMAL(18,4) NOT NULL DEFAULT 0,
  rate               DECIMAL(18,4) NOT NULL DEFAULT 0,
  remarks            TEXT NULL,
  KEY idx_grn_items (grnId),
  CONSTRAINT fk_grn_item_grn FOREIGN KEY (grnId) REFERENCES grn_receipts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
