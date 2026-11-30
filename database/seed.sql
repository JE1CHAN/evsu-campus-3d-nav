-- =====================================================================
-- SAMPLE / PLACEHOLDER DATA — replace with real EVSU-OC data.
-- None of these building names, rooms, or faculty are verified.
-- Run after schema.sql:  mysql -u root -p evsu_navigator < database/seed.sql
-- =====================================================================
USE evsu_navigator;

INSERT INTO buildings (id, name, spline_object_name, description) VALUES
  (1, 'IT Building',             'building_it',      'Houses the computer laboratories and the IT department offices.'),
  (2, 'Library',                 'building_library', 'Campus library with reading areas and a study room.'),
  (3, 'Administration Building', 'building_admin',   'Registrar, cashier, and administrative offices.');

INSERT INTO rooms (id, building_id, room_number, purpose) VALUES
  (1, 1, '101',  'Computer Laboratory 1'),
  (2, 1, '102',  'Computer Laboratory 2'),
  (3, 1, '201',  'IT Department Faculty Room'),
  (4, 2, 'G-01', 'Main Reading Area'),
  (5, 3, '101',  'Registrar''s Office'),
  (6, 3, '102',  'Cashier');

INSERT INTO faculty (name, department, room_id, schedule) VALUES
  ('Prof. Sample One', 'Information Technology', 3, 'Mon/Wed 9:00-11:00 consultation'),
  ('Prof. Sample Two', 'Information Technology', 3, 'Tue/Thu 13:00-15:00 consultation'),
  ('Ms. Sample Three', 'Registrar',              5, 'Mon-Fri 8:00-17:00');

INSERT INTO search_logs (user_query) VALUES
  ('where is the registrar'),
  ('where can i find the registrar office'),
  ('what time does the library open'),
  ('library hours'),
  ('which room is computer lab 1');
