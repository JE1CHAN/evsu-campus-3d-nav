-- Add Prof. Marc Fritz Y. Aseo to the IT Faculty directory without reseeding campus data.
-- Safe to rerun. Ensure the IT Faculty office and profile-detail columns exist first.
USE evsu_navigator;

DROP PROCEDURE IF EXISTS add_it_instructor_aseo;
DELIMITER //
CREATE PROCEDURE add_it_instructor_aseo()
BEGIN
  DECLARE it_office_count INT DEFAULT 0;

  SELECT COUNT(*) INTO it_office_count
    FROM building_directory_offices
    WHERE id = 'itb-it-faculty';

  IF it_office_count = 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Could not add Prof. Aseo: IT Faculty directory office is missing.';
  END IF;

  UPDATE building_directory_staff
    SET sort_order = CASE name
      WHEN 'IT FACULTY MEMBER 2 (PLACEHOLDER)' THEN 3
      WHEN 'IT FACULTY MEMBER 3 (PLACEHOLDER)' THEN 4
      WHEN 'IT FACULTY MEMBER 4 (PLACEHOLDER)' THEN 5
      ELSE sort_order
    END
    WHERE office_id = 'itb-it-faculty'
      AND name IN (
        'IT FACULTY MEMBER 2 (PLACEHOLDER)',
        'IT FACULTY MEMBER 3 (PLACEHOLDER)',
        'IT FACULTY MEMBER 4 (PLACEHOLDER)'
      );

  IF NOT EXISTS (
    SELECT 1
    FROM building_directory_staff
    WHERE office_id = 'itb-it-faculty'
      AND (
        email = 'marcfritz.aseo@evsu.edu.ph'
        OR name = 'PROF. MARC FRITZ Y. ASEO'
      )
  ) THEN
    INSERT INTO building_directory_staff
      (
        office_id,
        name,
        staff_rank,
        position,
        email,
        avatar,
        specializations,
        education,
        sort_order
      )
    VALUES (
      'itb-it-faculty',
      'PROF. MARC FRITZ Y. ASEO',
      'Instructor I',
      'Information Technology Department',
      'marcfritz.aseo@evsu.edu.ph',
      '/assets/faculty_pics/marc-fritz-y-aseo-avatar.jpg',
      JSON_ARRAY('Computer Programming', 'Networking'),
      JSON_ARRAY(
        'Master of Science in Information Technology 18 units (Present)',
        'Bachelor of Science in Information Technology'
      ),
      2
    );
  END IF;
END//
DELIMITER ;

CALL add_it_instructor_aseo();
DROP PROCEDURE add_it_instructor_aseo;
