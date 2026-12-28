-- =====================================================================
-- SAMPLE / PLACEHOLDER DATA — replace with real EVSU-OC data.
-- None of these building names, rooms, or faculty are verified.
-- Safe to rerun: existing matching rows are left in place; unrelated data is not deleted.
-- Run after schema.sql:  mysql -u root -p evsu_navigator < database/seed.sql
-- =====================================================================
USE evsu_navigator;

INSERT INTO buildings (name, spline_object_name, description) VALUES
  ('IT Building',             'building_it',      'Houses the computer laboratories and the IT department offices.'),
  ('LGU Building',            'building_library', 'Houses the campus Library on the 2nd floor, with reading areas, books and quiet study spaces for students.'),
  ('Administration Building', 'building_admin',   'Registrar, cashier, and administrative offices.')
ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(buildings.id);

INSERT INTO building_directory_rooms (building_id, name, floor, sort_order)
SELECT b.id, seed.name, '', seed.sort_order
FROM (
  SELECT 'IT Building' AS building_name, 'Room 101 - Computer Laboratory 1' AS name, 1 AS sort_order
  UNION ALL SELECT 'IT Building', 'Room 102 - Computer Laboratory 2', 2
  UNION ALL SELECT 'IT Building', 'Room 201 - IT Department Faculty Room', 3
  UNION ALL SELECT 'LGU Building', 'Library (2nd Floor) - Main Reading Area', 1
  UNION ALL SELECT 'Administration Building', 'Room 101 - Registrar''s Office', 1
  UNION ALL SELECT 'Administration Building', 'Room 102 - Cashier', 2
) AS seed
JOIN buildings AS b ON b.name = seed.building_name
WHERE NOT EXISTS (
  SELECT 1
  FROM building_directory_rooms AS existing
  WHERE existing.building_id = b.id AND existing.name = seed.name
);

INSERT INTO faculty (name, department, room_id, schedule)
SELECT seed.name, seed.department, directory_room.id, seed.schedule
FROM (
  SELECT 'Prof. Sample One' AS name, 'Information Technology' AS department,
         'IT Building' AS building_name, 'Room 201 - IT Department Faculty Room' AS room_name,
         'Mon/Wed 9:00-11:00 consultation' AS schedule
  UNION ALL SELECT 'Prof. Sample Two', 'Information Technology', 'IT Building',
         'Room 201 - IT Department Faculty Room', 'Tue/Thu 13:00-15:00 consultation'
  UNION ALL SELECT 'Ms. Sample Three', 'Registrar', 'Administration Building',
         'Room 101 - Registrar''s Office', 'Mon-Fri 8:00-17:00'
) AS seed
JOIN buildings AS b ON b.name = seed.building_name
JOIN building_directory_rooms AS directory_room
  ON directory_room.building_id = b.id AND directory_room.name = seed.room_name
WHERE NOT EXISTS (
  SELECT 1
  FROM faculty AS f
  WHERE f.name = seed.name
    AND f.department = seed.department
    AND f.room_id = directory_room.id
    AND f.schedule = seed.schedule
);
