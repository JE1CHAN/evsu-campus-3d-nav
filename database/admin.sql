-- Upgrade an existing EVSU Navigator database for the admin page.
-- Safe to run repeatedly. Run database/schema.sql first on a new installation.
USE evsu_navigator;

CREATE TABLE IF NOT EXISTS events (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title        VARCHAR(200) NOT NULL,
  category     VARCHAR(32)  NOT NULL DEFAULT 'event',
  starts_at    DATETIME     NOT NULL,
  ends_at      DATETIME     NULL,
  venue_label  VARCHAR(160) NOT NULL,
  building_id  INT UNSIGNED NULL,
  description  TEXT         NULL,
  organizer    VARCHAR(120) NOT NULL DEFAULT 'SASO',
  status       VARCHAR(24)  NOT NULL DEFAULT 'tentative',
  is_published TINYINT(1)   NOT NULL DEFAULT 1,
  external_id  VARCHAR(255) NULL,
  source       VARCHAR(32)  NOT NULL DEFAULT 'local',
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_events_external_id (external_id),
  KEY idx_events_starts_at (starts_at),
  KEY idx_events_category (category),
  CONSTRAINT fk_events_building
    FOREIGN KEY (building_id) REFERENCES buildings (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

SET @has_is_published = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'events'
    AND column_name = 'is_published'
);
SET @admin_migration = IF(
  @has_is_published = 0,
  'ALTER TABLE events ADD COLUMN is_published TINYINT(1) NOT NULL DEFAULT 1 AFTER status',
  'SELECT ''events.is_published already exists'' AS migration_status'
);
PREPARE admin_migration_stmt FROM @admin_migration;
EXECUTE admin_migration_stmt;
DEALLOCATE PREPARE admin_migration_stmt;
