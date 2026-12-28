CREATE DATABASE IF NOT EXISTS evsu_navigator
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE evsu_navigator;

CREATE TABLE IF NOT EXISTS buildings (
  id                 INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  name               VARCHAR(120)  NOT NULL,
  spline_object_name VARCHAR(100)  NULL,
  description        TEXT          NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_buildings_name (name),
  UNIQUE KEY uq_buildings_spline_object (spline_object_name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS building_directory_rooms (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  building_id  INT UNSIGNED NOT NULL,
  name         VARCHAR(255) NOT NULL,
  floor        VARCHAR(60)  NOT NULL DEFAULT '',
  sort_order   INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_building_directory_rooms_building (building_id, sort_order),
  CONSTRAINT fk_building_directory_rooms_building
    FOREIGN KEY (building_id) REFERENCES buildings (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS building_directory_offices (
  id           VARCHAR(64)  NOT NULL,
  building_id  INT UNSIGNED NOT NULL,
  name         VARCHAR(200) NOT NULL,
  floor        VARCHAR(60)  NOT NULL DEFAULT '',
  sort_order   INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_building_directory_offices_building (building_id, sort_order),
  CONSTRAINT fk_building_directory_offices_building
    FOREIGN KEY (building_id) REFERENCES buildings (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS building_directory_staff (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  office_id    VARCHAR(64)  NOT NULL,
  name         VARCHAR(150) NOT NULL,
  staff_rank   VARCHAR(120) NULL,
  position     VARCHAR(200) NULL,
  email        VARCHAR(254) NULL,
  avatar       VARCHAR(500) NULL,
  specializations JSON NULL,
  education    JSON NULL,
  sort_order   INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_building_directory_staff_office (office_id, sort_order),
  CONSTRAINT fk_building_directory_staff_office
    FOREIGN KEY (office_id) REFERENCES building_directory_offices (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS faculty (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(150) NOT NULL,
  department  VARCHAR(120) NOT NULL,
  room_id     INT UNSIGNED NULL,
  schedule    TEXT         NULL,
  PRIMARY KEY (id),
  KEY idx_faculty_department (department),
  CONSTRAINT fk_faculty_directory_room
    FOREIGN KEY (room_id) REFERENCES building_directory_rooms (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS search_logs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_query  VARCHAR(500)    NOT NULL,
  `timestamp` DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_search_logs_timestamp (`timestamp`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS trending_faqs (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  clustered_topic  VARCHAR(255) NOT NULL,
  frequency_count  INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_trending_frequency (frequency_count)
) ENGINE=InnoDB;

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

CREATE TABLE IF NOT EXISTS offices (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug           VARCHAR(64)  NOT NULL,
  name           VARCHAR(160) NOT NULL,
  category       VARCHAR(32)  NOT NULL DEFAULT 'student_services',
  what_it_does   TEXT         NOT NULL,
  hours_label    VARCHAR(120) NOT NULL,
  open_hour      TINYINT UNSIGNED NOT NULL DEFAULT 8,
  close_hour     DECIMAL(4,2) NOT NULL DEFAULT 17,
  open_days      VARCHAR(32)  NOT NULL DEFAULT '1,2,3,4,5',
  room_or_floor  VARCHAR(120) NOT NULL,
  building_id    INT UNSIGNED NULL,
  sort_order     INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_offices_slug (slug),
  KEY idx_offices_category (category),
  CONSTRAINT fk_offices_building
    FOREIGN KEY (building_id) REFERENCES buildings (id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS office_services (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  office_id          INT UNSIGNED NOT NULL,
  title              VARCHAR(160) NOT NULL,
  description        TEXT         NULL,
  requirements_json  TEXT         NOT NULL DEFAULT ('[]'),
  processing_time    VARCHAR(80)  NULL,
  fee_note           VARCHAR(120) NULL,
  sort_order         INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_office_services_office (office_id),
  CONSTRAINT fk_office_services_office
    FOREIGN KEY (office_id) REFERENCES offices (id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS service_guides (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug           VARCHAR(64)  NOT NULL,
  question_title VARCHAR(200) NOT NULL,
  summary        TEXT         NOT NULL,
  steps_json     TEXT         NOT NULL DEFAULT ('[]'),
  PRIMARY KEY (id),
  UNIQUE KEY uq_service_guides_slug (slug)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_credentials (
  id            INT UNSIGNED NOT NULL,
  password_hash VARCHAR(512) NOT NULL,
  auth_version  INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_password_reset_tokens (
  token_hash     CHAR(64) NOT NULL,
  expires_at     DATETIME NOT NULL,
  attempt_count  INT UNSIGNED NOT NULL DEFAULT 0,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (token_hash),
  KEY idx_admin_password_reset_expires (expires_at)
) ENGINE=InnoDB;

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
