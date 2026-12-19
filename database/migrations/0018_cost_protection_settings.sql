-- Migration 0018: configurable platform settings for cost protection
-- (quotas, budgets, degradation thresholds, emergency controls).

CREATE TABLE IF NOT EXISTS app_settings (
  settingKey   VARCHAR(100) NOT NULL PRIMARY KEY,
  settingValue TEXT NULL,
  updatedBy    VARCHAR(64) NULL,
  updatedAt    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO app_settings (settingKey, settingValue) VALUES
  ('cost.budgetMonthly', '0'),
  ('cost.warnPercent', '60'),
  ('cost.restrictPercent', '75'),
  ('cost.pausePercent', '90'),
  ('cost.globalPerMinute', '600'),
  ('cost.userPerMinute', '240'),
  ('cost.companyPerMinute', '360'),
  ('cost.ipPerMinute', '300'),
  ('cost.emergencyMode', 'off'),
  ('cost.reportConcurrency', '2'),
  ('cost.ocrConcurrency', '1'),
  ('cost.backupConcurrency', '1')
ON DUPLICATE KEY UPDATE settingKey = settingKey;
