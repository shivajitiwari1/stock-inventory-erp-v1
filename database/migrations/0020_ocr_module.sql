-- Migration 0020: local OCR module - documents, durable job queue, per-company
-- settings/quotas, usage counters and human-correction log.
-- OCR never posts stock; extracted data is only a draft for human verification.

CREATE TABLE IF NOT EXISTS ocr_documents (
  id             VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId      VARCHAR(64)  NOT NULL,
  fileName       VARCHAR(255) NOT NULL,
  storedPath     VARCHAR(500) NOT NULL,
  mimeType       VARCHAR(100) NOT NULL,
  sizeBytes      BIGINT       NOT NULL,
  sha256         CHAR(64)     NOT NULL,
  docType        VARCHAR(30)  NULL,
  status         VARCHAR(20)  NOT NULL DEFAULT 'QUEUED',
  pages          INT          NOT NULL DEFAULT 1,
  extractedJson  LONGTEXT     NULL,
  confidence     DECIMAL(5,2) NULL,
  errorText      VARCHAR(1000) NULL,
  uploadedBy     VARCHAR(64)  NULL,
  uploadedByName VARCHAR(255) NULL,
  reviewedBy     VARCHAR(64)  NULL,
  reviewedAt     DATETIME     NULL,
  createdAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ocr_company_hash (companyId, sha256),
  KEY idx_ocr_status (companyId, status),
  CONSTRAINT fk_ocr_doc_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ocr_jobs (
  id           VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId    VARCHAR(64) NOT NULL,
  documentId   VARCHAR(64) NOT NULL,
  status       VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  attempts     INT NOT NULL DEFAULT 0,
  maxAttempts  INT NOT NULL DEFAULT 3,
  progress     INT NOT NULL DEFAULT 0,
  errorText    VARCHAR(1000) NULL,
  lockedAt     DATETIME NULL,
  lockedBy     VARCHAR(64) NULL,
  createdAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ocr_job_document (documentId),
  KEY idx_ocr_job_claim (status, createdAt),
  CONSTRAINT fk_ocr_job_doc FOREIGN KEY (documentId) REFERENCES ocr_documents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ocr_settings (
  companyId      VARCHAR(64) NOT NULL PRIMARY KEY,
  enabled        TINYINT(1)  NOT NULL DEFAULT 0,
  suspended      TINYINT(1)  NOT NULL DEFAULT 0,
  monthlyPageLimit INT       NOT NULL DEFAULT 100,
  dailyPageLimit   INT       NOT NULL DEFAULT 20,
  maxUploadMb     INT        NOT NULL DEFAULT 15,
  storageQuotaMb  INT        NOT NULL DEFAULT 2048,
  updatedBy      VARCHAR(64) NULL,
  updatedAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ocr_settings_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO ocr_settings (companyId, enabled) SELECT id, 0 FROM companies;

CREATE TABLE IF NOT EXISTS ocr_usage (
  id        VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId VARCHAR(64) NOT NULL,
  usageDate DATE        NOT NULL,
  pages     INT         NOT NULL DEFAULT 0,
  UNIQUE KEY uq_ocr_usage_day (companyId, usageDate),
  CONSTRAINT fk_ocr_usage_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ocr_corrections (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId   VARCHAR(64) NOT NULL,
  documentId  VARCHAR(64) NOT NULL,
  fieldKey    VARCHAR(100) NOT NULL,
  oldValue    TEXT NULL,
  newValue    TEXT NULL,
  correctedBy VARCHAR(64) NULL,
  correctedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ocr_corr_doc (documentId),
  CONSTRAINT fk_ocr_corr_doc FOREIGN KEY (documentId) REFERENCES ocr_documents(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
