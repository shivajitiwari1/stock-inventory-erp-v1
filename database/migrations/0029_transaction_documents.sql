-- Generic supporting documents for transaction records (PO, DMR, supplier invoice, etc.)
-- Reuses private Supabase Storage object keys; no existing data changed.

CREATE TABLE IF NOT EXISTS transaction_documents (
  id           VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId    VARCHAR(64)  NOT NULL,
  entityType   VARCHAR(40)  NOT NULL,
  entityId     VARCHAR(64)  NOT NULL,
  category     VARCHAR(60)  NOT NULL DEFAULT 'SUPPORTING_DOCUMENT',
  fileName     VARCHAR(255) NOT NULL,
  storedPath   TEXT         NOT NULL,
  mimeType     VARCHAR(100) NOT NULL,
  sizeBytes    BIGINT       NOT NULL,
  sha256       CHAR(64)     NOT NULL,
  uploadedBy   VARCHAR(64)  NULL,
  uploadedByName VARCHAR(255) NULL,
  createdAt    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_tdoc_entity (companyId, entityType, entityId),
  KEY idx_tdoc_hash (companyId, entityType, entityId, sha256)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
