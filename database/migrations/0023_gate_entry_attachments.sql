-- MySQL/local migration: gate entry document attachments.
CREATE TABLE IF NOT EXISTS gate_entry_attachments (
  id             VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId      VARCHAR(64)  NOT NULL,
  gateEntryId    VARCHAR(64)  NOT NULL,
  category       VARCHAR(30)  NOT NULL DEFAULT 'GATE_ENTRY',
  fileName       VARCHAR(255) NOT NULL,
  storedPath     VARCHAR(500) NOT NULL,
  mimeType       VARCHAR(100) NOT NULL,
  sizeBytes      BIGINT       NOT NULL,
  sha256         CHAR(64)     NOT NULL,
  uploadedBy     VARCHAR(64)  NULL,
  uploadedByName VARCHAR(255) NULL,
  createdAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_gate_attach_dedupe (gateEntryId, sha256),
  KEY idx_gate_attach_company (companyId),
  KEY idx_gate_attach_entry (gateEntryId),
  CONSTRAINT fk_gate_attach_entry FOREIGN KEY (gateEntryId) REFERENCES gate_entries(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
