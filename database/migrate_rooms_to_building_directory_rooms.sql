-- One-time migration for existing databases.
-- Back up the database first. This migration stops unless both rooms and all
-- faculty room assignments are empty; it never silently discards room data.
-- Run with: mysql -u root -p evsu_navigator < database/migrate_rooms_to_building_directory_rooms.sql
USE evsu_navigator;

DROP PROCEDURE IF EXISTS migrate_empty_rooms_to_directory;
DELIMITER //
CREATE PROCEDURE migrate_empty_rooms_to_directory()
BEGIN
  DECLARE legacy_room_count INT DEFAULT 0;
  DECLARE assigned_faculty_count INT DEFAULT 0;

  SELECT COUNT(*) INTO legacy_room_count FROM rooms;
  SELECT COUNT(*) INTO assigned_faculty_count
    FROM faculty
    WHERE room_id IS NOT NULL;

  IF legacy_room_count <> 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Migration stopped: rooms is not empty. Migrate those records before dropping it.';
  END IF;

  IF assigned_faculty_count <> 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Migration stopped: faculty room assignments exist. Reassign them before dropping rooms.';
  END IF;

  ALTER TABLE faculty
    ADD CONSTRAINT fk_faculty_directory_room
    FOREIGN KEY (room_id) REFERENCES building_directory_rooms (id)
    ON DELETE SET NULL ON UPDATE CASCADE;
  ALTER TABLE faculty DROP FOREIGN KEY fk_faculty_room;
  DROP TABLE rooms;
END//
DELIMITER ;

CALL migrate_empty_rooms_to_directory();
DROP PROCEDURE migrate_empty_rooms_to_directory;
