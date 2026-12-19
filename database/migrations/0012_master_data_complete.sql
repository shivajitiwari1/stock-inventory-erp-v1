-- Migration 0012: remaining master data tables (branches, projects, departments,
-- brands, tax rates, payment terms, reason codes), each company-scoped.

CREATE TABLE IF NOT EXISTS branches (
  id        VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId VARCHAR(64)  NOT NULL,
  code      VARCHAR(30)  NOT NULL,
  name      VARCHAR(150) NOT NULL,
  address   TEXT         NULL,
  city      VARCHAR(100) NULL,
  state     VARCHAR(100) NULL,
  pincode   VARCHAR(15)  NULL,
  gstin     VARCHAR(20)  NULL,
  status    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_branch_company_code (companyId, code),
  CONSTRAINT fk_branch_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS projects (
  id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId   VARCHAR(64)  NOT NULL,
  code        VARCHAR(30)  NOT NULL,
  name        VARCHAR(150) NOT NULL,
  siteAddress TEXT         NULL,
  city        VARCHAR(100) NULL,
  state       VARCHAR(100) NULL,
  status      VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_project_company_code (companyId, code),
  CONSTRAINT fk_project_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS departments (
  id        VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId VARCHAR(64)  NOT NULL,
  code      VARCHAR(30)  NOT NULL,
  name      VARCHAR(150) NOT NULL,
  status    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_department_company_code (companyId, code),
  CONSTRAINT fk_department_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS brands (
  id        VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId VARCHAR(64)  NOT NULL,
  name      VARCHAR(150) NOT NULL,
  status    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_brand_company_name (companyId, name),
  CONSTRAINT fk_brand_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tax_rates (
  id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId   VARCHAR(64)  NOT NULL,
  code        VARCHAR(30)  NOT NULL,
  name        VARCHAR(100) NOT NULL,
  ratePercent DECIMAL(8,4) NOT NULL DEFAULT 0,
  cgstPercent DECIMAL(8,4) NULL,
  sgstPercent DECIMAL(8,4) NULL,
  igstPercent DECIMAL(8,4) NULL,
  status      VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tax_company_code (companyId, code),
  CONSTRAINT fk_tax_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_terms (
  id        VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId VARCHAR(64)  NOT NULL,
  code      VARCHAR(30)  NOT NULL,
  name      VARCHAR(150) NOT NULL,
  days      INT          NOT NULL DEFAULT 0,
  status    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payterm_company_code (companyId, code),
  CONSTRAINT fk_payterm_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reason_codes (
  id        VARCHAR(64)  NOT NULL PRIMARY KEY,
  companyId VARCHAR(64)  NOT NULL,
  code      VARCHAR(30)  NOT NULL,
  name      VARCHAR(150) NOT NULL,
  appliesTo VARCHAR(50)  NULL,
  status    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reason_company_code (companyId, code),
  CONSTRAINT fk_reason_company FOREIGN KEY (companyId) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
