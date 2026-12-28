-- Adds staff accounts, the change log and the recovery email setting for the admin page to an
-- existing database. Safe to rerun: it only creates missing tables and changes no existing data.
-- Fresh databases receive these tables from database/schema.sql.
USE evsu_navigator;

CREATE TABLE IF NOT EXISTS admin_accounts (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username      VARCHAR(32)  NOT NULL,
  display_name  VARCHAR(120) NOT NULL,
  role          VARCHAR(16)  NOT NULL DEFAULT 'staff',
  password_hash VARCHAR(512) NOT NULL,
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,
  auth_version  INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admin_accounts_username (username)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_change_log (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_at   DATETIME     NOT NULL,
  username     VARCHAR(32)  NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  action       VARCHAR(40)  NOT NULL,
  item_type    VARCHAR(40)  NOT NULL,
  item_name    VARCHAR(255) NOT NULL,
  changes      JSON         NOT NULL,
  PRIMARY KEY (id),
  KEY idx_admin_change_log_username (username)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_recovery_email (
  id        INT UNSIGNED NOT NULL,
  email     VARCHAR(254) NOT NULL,
  signature CHAR(64)     NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB;
