-- Add profile detail fields to directory staff and populate Prof. Aseo's profile.
-- Safe to rerun. Apply to an existing database before deploying this version.
USE evsu_navigator;

DROP PROCEDURE IF EXISTS migrate_faculty_profiles;
DELIMITER //
CREATE PROCEDURE migrate_faculty_profiles()
BEGIN
  DECLARE has_specializations INT DEFAULT 0;
  DECLARE has_education INT DEFAULT 0;

  SELECT COUNT(*) INTO has_specializations
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'building_directory_staff'
      AND COLUMN_NAME = 'specializations';
  IF has_specializations = 0 THEN
    ALTER TABLE building_directory_staff
      ADD COLUMN specializations JSON NULL;
  END IF;

  SELECT COUNT(*) INTO has_education
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'building_directory_staff'
      AND COLUMN_NAME = 'education';
  IF has_education = 0 THEN
    ALTER TABLE building_directory_staff
      ADD COLUMN education JSON NULL;
  END IF;

  UPDATE building_directory_staff
    SET specializations = COALESCE(
          specializations,
          JSON_ARRAY('Computer Programming', 'Networking')
        ),
        education = COALESCE(
          education,
          JSON_ARRAY(
            'Master of Science in Information Technology 18 units (Present)',
            'Bachelor of Science in Information Technology'
          )
        ),
        avatar = CASE
          WHEN avatar IS NULL OR avatar = ''
            OR avatar = '/assets/faculty_pics/MARC%20FRITZ%20Y.%20ASEO.JPG'
          THEN '/assets/faculty_pics/marc-fritz-y-aseo-avatar.jpg'
          ELSE avatar
        END
    WHERE email = 'marcfritz.aseo@evsu.edu.ph'
      AND office_id = 'itb-it-faculty';
END//
DELIMITER ;

CALL migrate_faculty_profiles();
DROP PROCEDURE migrate_faculty_profiles;
