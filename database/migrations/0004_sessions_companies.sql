-- Migration 0004: session revocation + company/platform administration

ALTER TABLE users ADD COLUMN sessionVersion INT NOT NULL DEFAULT 0;

-- Platform-level flag on memberships (company admin vs plain member)
ALTER TABLE company_memberships ADD COLUMN isCompanyAdmin TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS user_sessions (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  userId      VARCHAR(64) NOT NULL,
  tokenHash   CHAR(64) NOT NULL,
  ipAddress   VARCHAR(64) NULL,
  userAgent   VARCHAR(255) NULL,
  createdAt   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  lastSeenAt  DATETIME NULL,
  revokedAt   DATETIME NULL,
  UNIQUE KEY uq_session_token (tokenHash),
  KEY idx_session_user (userId),
  CONSTRAINT fk_session_user FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
