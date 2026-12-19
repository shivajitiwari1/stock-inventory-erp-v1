-- Migration 0002: multi-company foundation + DMR staging/import ledger
-- Phase B/C of the master specification (local host only, InnoDB).

CREATE TABLE IF NOT EXISTS companies (
  id         VARCHAR(64)  NOT NULL PRIMARY KEY,
  code       VARCHAR(50)  NOT NULL,
  name       VARCHAR(255) NOT NULL,
  legalName  VARCHAR(255) NULL,
  gstin      VARCHAR(20)  NULL,
  pan        VARCHAR(15)  NULL,
  address    TEXT NULL,
  city       VARCHAR(100) NULL,
  state      VARCHAR(100) NULL,
  pincode    VARCHAR(10)  NULL,
  country    VARCHAR(100) DEFAULT 'India',
  phone      VARCHAR(50)  NULL,
  email      VARCHAR(255) NULL,
  logoPath   TEXT NULL,
  status     VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_companies_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS company_memberships (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId   VARCHAR(64) NOT NULL,
  userId      VARCHAR(64) NOT NULL,
  role        VARCHAR(50) NOT NULL DEFAULT 'STAFF',
  permissions LONGTEXT NULL,
  status      VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  createdAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_membership_company_user (companyId, userId),
  KEY idx_membership_user (userId),
  CONSTRAINT fk_membership_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_user    FOREIGN KEY (userId)    REFERENCES users(id)     ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── DMR historical import (read-only register; never posts stock) ─────────────

CREATE TABLE IF NOT EXISTS dmr_import_batches (
  id           VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId    VARCHAR(64)  NOT NULL,
  fileName     VARCHAR(255) NOT NULL,
  fileSha256   CHAR(64)     NOT NULL,
  filePath     TEXT         NOT NULL,
  fileSize     BIGINT       NOT NULL DEFAULT 0,
  sheetCount   INT          NOT NULL DEFAULT 0,
  status       VARCHAR(30)  NOT NULL DEFAULT 'UPLOADED',
  importMode   VARCHAR(40)  NOT NULL DEFAULT 'HISTORICAL_REGISTER_ONLY',
  operatorId   VARCHAR(64)  NULL,
  operatorName VARCHAR(255) NULL,
  totalRows    INT NOT NULL DEFAULT 0,
  validRows    INT NOT NULL DEFAULT 0,
  warningRows  INT NOT NULL DEFAULT 0,
  errorRows    INT NOT NULL DEFAULT 0,
  createdAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dmr_batch_file (companyId, fileSha256),
  CONSTRAINT fk_dmr_batch_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dmr_import_rows (
  id                 VARCHAR(64)  NOT NULL PRIMARY KEY,
  batchId            VARCHAR(64)  NOT NULL,
  sheetName          VARCHAR(100) NOT NULL,
  rowNumber          INT          NOT NULL,
  rawJson            LONGTEXT     NOT NULL,
  legacyMrnNo        VARCHAR(50)  NULL,
  receiptDateRaw     VARCHAR(50)  NULL,
  receiptDateParsed  DATE         NULL,
  vehicleRaw         VARCHAR(100) NULL,
  gateEntryNo        VARCHAR(50)  NULL,
  challanNo          VARCHAR(50)  NULL,
  billNo             VARCHAR(50)  NULL,
  vendorRaw          VARCHAR(255) NULL,
  descriptionRaw     TEXT         NULL,
  billingName        VARCHAR(255) NULL,
  materialName       VARCHAR(255) NULL,
  measurement        VARCHAR(100) NULL,
  unitRaw            VARCHAR(20)  NULL,
  qty                DECIMAL(18,4) NULL,
  rate               DECIMAL(18,6) NULL,
  amount             DECIMAL(18,4) NULL,
  taxPercent         DECIMAL(10,4) NULL,
  gstAmount          DECIMAL(18,4) NULL,
  cgstAmount         DECIMAL(18,4) NULL,
  freightAmount      DECIMAL(18,4) NULL,
  billAmount         DECIMAL(18,4) NULL,
  extraRaw           TEXT NULL,
  remarkRaw          TEXT NULL,
  validationStatus   VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
  issueCodes         VARCHAR(500) NULL,
  duplicateFingerprint CHAR(64)   NULL,
  UNIQUE KEY uq_dmr_row (batchId, sheetName, rowNumber),
  KEY idx_dmr_row_mrn (legacyMrnNo),
  KEY idx_dmr_row_vendor (vendorRaw),
  KEY idx_dmr_row_status (validationStatus),
  CONSTRAINT fk_dmr_row_batch FOREIGN KEY (batchId) REFERENCES dmr_import_batches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dmr_import_exceptions (
  id         VARCHAR(64) NOT NULL PRIMARY KEY,
  batchId    VARCHAR(64) NOT NULL,
  rowId      VARCHAR(64) NULL,
  severity   VARCHAR(10) NOT NULL DEFAULT 'WARNING',
  code       VARCHAR(50) NOT NULL,
  message    TEXT NOT NULL,
  resolved   TINYINT(1) NOT NULL DEFAULT 0,
  resolution TEXT NULL,
  resolvedBy VARCHAR(64) NULL,
  resolvedAt DATETIME NULL,
  createdAt  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_dmr_exc_batch (batchId),
  KEY idx_dmr_exc_resolved (resolved),
  CONSTRAINT fk_dmr_exc_batch FOREIGN KEY (batchId) REFERENCES dmr_import_batches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dmr_mapping_rules (
  id               VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId        VARCHAR(64)  NOT NULL,
  entityType       VARCHAR(30)  NOT NULL, -- SUPPLIER | PRODUCT | UOM | BILLING_ENTITY | BRAND
  rawValue         VARCHAR(255) NOT NULL,
  approvedEntityId VARCHAR(64)  NULL,
  approvedLabel    VARCHAR(255) NULL,
  status           VARCHAR(20)  NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | REJECTED
  reviewerId       VARCHAR(64)  NULL,
  createdAt        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dmr_map (companyId, entityType, rawValue),
  CONSTRAINT fk_dmr_map_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS legacy_receipt_links (
  id                VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId         VARCHAR(64) NOT NULL,
  sourceRowId       VARCHAR(64) NOT NULL,
  canonicalReceiptId VARCHAR(64) NULL,
  historicalMode    TINYINT(1) NOT NULL DEFAULT 1,
  postingReference  VARCHAR(100) NULL,
  createdAt         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_legacy_link_row (sourceRowId),
  CONSTRAINT fk_legacy_link_company FOREIGN KEY (companyId) REFERENCES companies(id),
  CONSTRAINT fk_legacy_link_row     FOREIGN KEY (sourceRowId) REFERENCES dmr_import_rows(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
