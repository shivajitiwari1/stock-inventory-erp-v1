-- Migration 0017: SaaS platform layer - subscriptions, module entitlements,
-- support tickets. Company activation/suspension uses companies.status.

ALTER TABLE companies
  ADD COLUMN plan VARCHAR(20) NOT NULL DEFAULT 'FREE';

CREATE TABLE IF NOT EXISTS company_modules (
  id        VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId VARCHAR(64) NOT NULL,
  moduleKey VARCHAR(50) NOT NULL,
  enabled   TINYINT(1) NOT NULL DEFAULT 1,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_module_company_key (companyId, moduleKey),
  CONSTRAINT fk_module_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subscriptions (
  id           VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId    VARCHAR(64) NOT NULL,
  plan         VARCHAR(20) NOT NULL DEFAULT 'FREE',
  status       VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  pricePerMonth DECIMAL(18,2) NOT NULL DEFAULT 0,
  maxUsers     INT NULL,
  startedAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expiresAt    DATETIME NULL,
  notes        VARCHAR(500) NULL,
  createdAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_sub_company (companyId),
  CONSTRAINT fk_sub_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS support_tickets (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId   VARCHAR(64) NOT NULL,
  subject     VARCHAR(200) NOT NULL,
  description TEXT NULL,
  priority    VARCHAR(10) NOT NULL DEFAULT 'NORMAL',
  status      VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  createdBy   VARCHAR(64) NULL,
  createdByName VARCHAR(255) NULL,
  resolvedAt  DATETIME NULL,
  createdAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_ticket_company (companyId),
  CONSTRAINT fk_ticket_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
