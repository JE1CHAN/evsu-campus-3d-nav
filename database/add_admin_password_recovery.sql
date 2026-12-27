-- Apply or rerun on an existing MySQL database before deploying email recovery.
-- Fresh databases receive these tables from database/schema.sql.
USE evsu_navigator;

CREATE TABLE IF NOT EXISTS admin_credentials (
  id            INT UNSIGNED NOT NULL,
  password_hash VARCHAR(512) NOT NULL,
  auth_version  INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_password_reset_tokens (
  token_hash    CHAR(64) NOT NULL,
  expires_at    DATETIME NOT NULL,
  attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (token_hash),
  KEY idx_admin_password_reset_expires (expires_at)
) ENGINE=InnoDB;

-- Add the attempt counter when upgrading a database created by the earlier link-based version.
SET @has_attempt_count = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'admin_password_reset_tokens'
    AND column_name = 'attempt_count'
);
SET @admin_recovery_attempt_migration = IF(
  @has_attempt_count = 0,
  'ALTER TABLE admin_password_reset_tokens ADD COLUMN attempt_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER expires_at',
  'SELECT ''admin_password_reset_tokens.attempt_count already exists'' AS migration_status'
);
PREPARE admin_recovery_attempt_stmt FROM @admin_recovery_attempt_migration;
EXECUTE admin_recovery_attempt_stmt;
DEALLOCATE PREPARE admin_recovery_attempt_stmt;
