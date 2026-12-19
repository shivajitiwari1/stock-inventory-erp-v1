-- Migration 0019: configurable approval policies per document type.
-- The approval engine reads these steps on submit; ADMIN single-step is the
-- fallback whenever a document type has no configured policy.

CREATE TABLE IF NOT EXISTS approval_policies (
  id           VARCHAR(64) NOT NULL PRIMARY KEY,
  companyId    VARCHAR(64) NOT NULL,
  docType      VARCHAR(30) NOT NULL,
  stepNo       INT NOT NULL,
  requiredRole VARCHAR(50) NOT NULL,
  enabled      TINYINT(1) NOT NULL DEFAULT 1,
  createdAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_policy_doc_step (companyId, docType, stepNo),
  CONSTRAINT fk_policy_company FOREIGN KEY (companyId) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO approval_policies (id, companyId, docType, stepNo, requiredRole)
SELECT CONCAT('apol_', c.id, '_', t.docType, '_1'), c.id, t.docType, 1, 'ADMIN'
FROM companies c
JOIN (SELECT 'MREQ' AS docType UNION ALL SELECT 'PR' UNION ALL SELECT 'PO' UNION ALL SELECT 'RFQ' UNION ALL SELECT 'COUNT') t;
