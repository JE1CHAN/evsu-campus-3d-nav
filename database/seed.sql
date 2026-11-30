-- =====================================================================
-- SAMPLE / PLACEHOLDER DATA — replace with real EVSU-OC data.
-- None of these building names, rooms, or faculty are verified.
-- Safe to rerun: existing matching rows are left in place; unrelated data is not deleted.
-- Run after schema.sql:  mysql -u root -p evsu_navigator < database/seed.sql
-- =====================================================================
USE evsu_navigator;

INSERT INTO buildings (name, spline_object_name, description) VALUES
  ('IT Building',             'building_it',      'Houses the computer laboratories and the IT department offices.'),
  ('Library',                 'building_library', 'Campus library with reading areas and a study room.'),
  ('Administration Building', 'building_admin',   'Registrar, cashier, and administrative offices.')
ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(buildings.id);

INSERT INTO rooms (building_id, room_number, purpose)
SELECT b.id, seed.room_number, seed.purpose
FROM (
  SELECT 'IT Building' AS building_name, '101' AS room_number, 'Computer Laboratory 1' AS purpose
  UNION ALL SELECT 'IT Building', '102', 'Computer Laboratory 2'
  UNION ALL SELECT 'IT Building', '201', 'IT Department Faculty Room'
  UNION ALL SELECT 'Library', 'G-01', 'Main Reading Area'
  UNION ALL SELECT 'Administration Building', '101', 'Registrar''s Office'
  UNION ALL SELECT 'Administration Building', '102', 'Cashier'
) AS seed
JOIN buildings AS b ON b.name = seed.building_name
ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(rooms.id);

INSERT INTO faculty (name, department, room_id, schedule)
SELECT seed.name, seed.department, r.id, seed.schedule
FROM (
  SELECT 'Prof. Sample One' AS name, 'Information Technology' AS department,
         'IT Building' AS building_name, '201' AS room_number,
         'Mon/Wed 9:00-11:00 consultation' AS schedule
  UNION ALL SELECT 'Prof. Sample Two', 'Information Technology', 'IT Building',
         '201', 'Tue/Thu 13:00-15:00 consultation'
  UNION ALL SELECT 'Ms. Sample Three', 'Registrar', 'Administration Building',
         '101', 'Mon-Fri 8:00-17:00'
) AS seed
JOIN buildings AS b ON b.name = seed.building_name
JOIN rooms AS r ON r.building_id = b.id AND r.room_number = seed.room_number
WHERE NOT EXISTS (
  SELECT 1
  FROM faculty AS f
  WHERE f.name = seed.name
    AND f.department = seed.department
    AND f.room_id = r.id
    AND f.schedule = seed.schedule
);

INSERT INTO search_logs (user_query)
SELECT seed.user_query
FROM (
  SELECT 'where is the registrar' AS user_query
  UNION ALL SELECT 'where can i find the registrar office'
  UNION ALL SELECT 'what time does the library open'
  UNION ALL SELECT 'library hours'
  UNION ALL SELECT 'which room is computer lab 1'
) AS seed
WHERE NOT EXISTS (
  SELECT 1 FROM search_logs AS log_entry WHERE log_entry.user_query = seed.user_query
);
