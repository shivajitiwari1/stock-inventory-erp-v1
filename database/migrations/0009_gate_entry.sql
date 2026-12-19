-- Migration 0009: Gate Entry (security gate log; never posts stock)

CREATE TABLE IF NOT EXISTS gate_entries (
  id               VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId        VARCHAR(64) NOT NULL,
  docNo            VARCHAR(30) NOT NULL,
  poId             VARCHAR(64) NULL,
  supplierId       VARCHAR(64) NULL,
  supplierName     VARCHAR(255) NULL,
  entryDate        DATE NULL,
  vehicleNo        VARCHAR(50) NULL,
  driverName       VARCHAR(150) NULL,
  transporterName  VARCHAR(150) NULL,
  challanNo        VARCHAR(50) NULL,
  billNo           VARCHAR(50) NULL,
  materialSummary  TEXT NULL,
  status           VARCHAR(20) NOT NULL DEFAULT 'ENTERED',
  remarks          TEXT NULL,
  createdBy        VARCHAR(64) NULL,
  createdByName    VARCHAR(255) NULL,
  exitAt           DATETIME NULL,
  createdAt        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_gate_doc (companyId, docNo),
  KEY idx_gate_po (poId),
  KEY idx_gate_status (companyId, status),
  CONSTRAINT fk_gate_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
