-- Migration 0022: platform payment records (manual payment verification,
-- payment status tracking, subscription invoices and revenue reports).

CREATE TABLE IF NOT EXISTS payments (
  id              VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId       VARCHAR(64) NOT NULL,
  invoiceNo       VARCHAR(64) NOT NULL,
  amount          DECIMAL(18,2) NOT NULL DEFAULT 0,
  currency        VARCHAR(3) NOT NULL DEFAULT 'INR',
  status          VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  method          VARCHAR(20) NULL,
  reference       VARCHAR(100) NULL,
  relatedSubscriptionId VARCHAR(64) NULL,
  paidAt         DATETIME NULL,
  createdAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_pay_company (companyId),
  KEY idx_pay_status (status),
  CONSTRAINT fk_pay_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
