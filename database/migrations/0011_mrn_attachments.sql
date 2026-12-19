-- Migration 0011: Material Received Note (MRN) fields on the existing GRN
-- receipt (one receipt transaction - MRN and GRN never post stock twice)
-- plus private multi-attachment storage metadata.

ALTER TABLE grn_receipts
  ADD COLUMN mrnNo VARCHAR(30) NULL,
  ADD COLUMN mrnDate DATE NULL,
  ADD COLUMN billDate DATE NULL,
  ADD COLUMN storeEntryNo VARCHAR(50) NULL,
  ADD COLUMN projectName VARCHAR(150) NULL,
  ADD COLUMN projectAddress TEXT NULL,
  ADD UNIQUE KEY uq_grn_mrn (companyId, mrnNo);

CREATE TABLE IF NOT EXISTS receipt_attachments (
  id              VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId       VARCHAR(64)  NOT NULL,
  grnId           VARCHAR(64)  NOT NULL,
  category        VARCHAR(30)  NOT NULL DEFAULT 'ORIGINAL_MRN',
  fileName        VARCHAR(255) NOT NULL,
  storedPath      VARCHAR(500) NOT NULL,
  mimeType        VARCHAR(100) NOT NULL,
  sizeBytes       BIGINT       NOT NULL,
  sha256          CHAR(64)     NOT NULL,
  uploadedBy      VARCHAR(64)  NULL,
  uploadedByName  VARCHAR(255) NULL,
  createdAt       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_attach_dedupe (grnId, sha256),
  KEY idx_attach_grn (grnId),
  KEY idx_attach_company (companyId),
  CONSTRAINT fk_attach_grn FOREIGN KEY (grnId) REFERENCES grn_receipts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
