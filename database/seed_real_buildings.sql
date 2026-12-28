-- =====================================================================
-- Real EVSU-OC building list (names taken from the Unity project's object names)
-- Run in MySQL:   USE evsu_navigator;   then   SOURCE seed_real_buildings.sql;
--
-- WARNING: this DELETES the sample faculty and buildings from seed.sql.
--          Directory rooms, offices and staff below are the canonical building-panel data.
--          (search_logs and trending_faqs are NOT touched.)
-- TODO(team): confirm every official name and replace placeholder staff details.
-- The object names (2nd column) must match the 3D model EXACTLY.
-- =====================================================================
USE evsu_navigator;

DELETE FROM faculty;
DELETE FROM buildings;

INSERT INTO buildings (name, spline_object_name, description) VALUES
 ('LGU Building',                    'building_library',              NULL),
 ('SASO Building',                   'building_saso',                 NULL),
 ('Old Technology Building',         'building_old_technology',       NULL),
 ('Gym',                             'building_gym',                  NULL),
 ('Canteen',                         'building_canteen',              NULL),
 ('Business Management Building',    'building_business_management',  NULL),
 ('IT Building',                     'building_it',                   NULL),
 ('Research & Development Building', 'building_research_development', NULL),
 ('Academic Building',               'building_academic',             NULL),
 ('Administration Building',         'building_admin',                NULL),
 ('Technology Building',             'building_technology',           NULL),
 ('ROTC & SSG Building',             'building_rotc_ssg',             NULL),
 ('Alumni Office',                   'building_alumni_office',        NULL),
 ('Guard House',                     'building_guardhouse',           NULL),
 ('Stage',                           'building_stage',                NULL),
 ('Maintenance Office',              'building_maintenance_office',   NULL);

-- Check: should list 16 rows.
SELECT id, name, spline_object_name FROM buildings ORDER BY name;

-- Building detail directory data transferred from the former JS directory.
INSERT INTO building_directory_rooms (building_id, name, floor, sort_order)
SELECT b.id, seed.name, seed.floor, seed.display_order
FROM (
  SELECT 'Academic Building' AS building_name, 'Science Laboratory (Room 14)' AS name, '1st Floor' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'Academic Building' AS building_name, 'Math (Room 15)' AS name, '1st Floor' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'Academic Building' AS building_name, 'Multimedia Room 3' AS name, '2nd Floor' AS floor, 3 AS display_order
  UNION ALL
  SELECT 'Academic Building' AS building_name, 'BSHM Classroom (Room 4)' AS name, '2nd Floor' AS floor, 4 AS display_order
  UNION ALL
  SELECT 'Academic Building' AS building_name, 'Function Hall' AS name, '3rd Floor' AS floor, 5 AS display_order
  UNION ALL
  SELECT 'SASO Building' AS building_name, 'Dance Room' AS name, '1st Floor' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'SASO Building' AS building_name, 'Workout/Gym Room' AS name, '1st Floor' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'IT Building' AS building_name, 'ITB 201 - IT Lecture Room' AS name, '2nd Floor' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'IT Building' AS building_name, 'IT Room 2 - Lecture Room' AS name, '2nd Floor' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'IT Building' AS building_name, 'ITB 203 - Computer Laboratory' AS name, '2nd Floor' AS floor, 3 AS display_order
  UNION ALL
  SELECT 'IT Building' AS building_name, 'IT Room 4 - Lecture Room' AS name, '2nd Floor' AS floor, 4 AS display_order
  UNION ALL
  SELECT 'IT Building' AS building_name, 'IT Room 5 - Lecture Room' AS name, '2nd Floor' AS floor, 5 AS display_order
  UNION ALL
  SELECT 'IT Building' AS building_name, 'ITB 205 - Multimedia Room' AS name, '2nd Floor' AS floor, 6 AS display_order
  UNION ALL
  SELECT 'LGU Building' AS building_name, 'Electronic Room' AS name, '1st Floor' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'Business Management Building' AS building_name, 'Mock Room' AS name, '' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'BEED ROOM 1' AS name, '' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'SCIENCE STOCK ROOM' AS name, '' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'BIOLOGY LABORATORY' AS name, '' AS floor, 3 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'PHYSICS/CHEMISTRY LABORATORY' AS name, '' AS floor, 4 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'BEED ROOM 2' AS name, '' AS floor, 5 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'BSED MATH - ROOM 8A' AS name, '' AS floor, 6 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'IND. TECH. ROOM B' AS name, '' AS floor, 7 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'ROOM 10' AS name, '' AS floor, 8 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'ROOM 5' AS name, '' AS floor, 9 AS display_order
  UNION ALL
  SELECT 'Old Technology Building' AS building_name, 'BTVTED-FSM LABORATORY ROOM' AS name, '' AS floor, 10 AS display_order
  UNION ALL
  SELECT 'Technology Building' AS building_name, 'SUPPLY AND EQUIPMENT STORAGE' AS name, '' AS floor, 1 AS display_order
) AS seed JOIN buildings AS b ON b.name = seed.building_name;

INSERT INTO building_directory_offices (id, building_id, name, floor, sort_order)
SELECT seed.id, b.id, seed.name, seed.floor, seed.display_order
FROM (
  SELECT 'acad-ed-dept' AS id, 'Academic Building' AS building_name, 'Education Department Office' AS name, '1st Floor' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'acad-qa' AS id, 'Academic Building' AS building_name, 'Quality Assurance and Accreditation Office' AS name, '1st Floor' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'acad-htm-dept' AS id, 'Academic Building' AS building_name, 'Hotel and Tourism Management Department Office (H.T.M Dept. Office)' AS name, '1st Floor' AS floor, 3 AS display_order
  UNION ALL
  SELECT 'acad-ahms' AS id, 'Academic Building' AS building_name, 'AHMS Office' AS name, '1st Floor' AS floor, 4 AS display_order
  UNION ALL
  SELECT 'acad-igp' AS id, 'Academic Building' AS building_name, 'IGP Office' AS name, '2nd Floor' AS floor, 5 AS display_order
  UNION ALL
  SELECT 'acad-director' AS id, 'Academic Building' AS building_name, 'Campus Director''s Office' AS name, '2nd Floor' AS floor, 6 AS display_order
  UNION ALL
  SELECT 'acad-hrmd' AS id, 'Academic Building' AS building_name, 'HRMD Office' AS name, '2nd Floor' AS floor, 7 AS display_order
  UNION ALL
  SELECT 'saso-main' AS id, 'SASO Building' AS building_name, 'SASO Office' AS name, '1st Floor' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'saso-sports' AS id, 'SASO Building' AS building_name, 'Sports Office' AS name, '1st Floor' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'itb-hrd' AS id, 'IT Building' AS building_name, 'Human Resource and Development Office' AS name, '1st Floor' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'itb-cashier' AS id, 'IT Building' AS building_name, 'Cashiering and Disbursing Office' AS name, 'Ground Floor' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'itb-accounting' AS id, 'IT Building' AS building_name, 'Accounting Office' AS name, '1st Floor' AS floor, 3 AS display_order
  UNION ALL
  SELECT 'itb-it-faculty' AS id, 'IT Building' AS building_name, 'IT Faculty Office' AS name, '1st Floor' AS floor, 4 AS display_order
  UNION ALL
  SELECT 'itb-registrar' AS id, 'IT Building' AS building_name, 'Office of the Campus Registrar' AS name, 'Ground Floor' AS floor, 5 AS display_order
  UNION ALL
  SELECT 'lib-main' AS id, 'LGU Building' AS building_name, 'Library' AS name, '2nd Floor' AS floor, 0 AS display_order
  UNION ALL
  SELECT 'lib-info-desk' AS id, 'LGU Building' AS building_name, 'Information Desk' AS name, '1st Floor' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'lib-librarian' AS id, 'LGU Building' AS building_name, 'Librarian''s Office' AS name, '1st Floor' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'bmb-clinic' AS id, 'Business Management Building' AS building_name, 'University Clinic' AS name, '' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'bmb-ipdo' AS id, 'Business Management Building' AS building_name, 'IPDO' AS name, '' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'bmb-bac' AS id, 'Business Management Building' AS building_name, 'BAC Secretariat Office' AS name, '' AS floor, 3 AS display_order
  UNION ALL
  SELECT 'bmb-spo' AS id, 'Business Management Building' AS building_name, 'Student Publication Office (SPO)' AS name, '' AS floor, 4 AS display_order
  UNION ALL
  SELECT 'rotc-ssg' AS id, 'ROTC & SSG Building' AS building_name, 'SUPREME STUDENT GOVERNMENT OFFICE (SSG)' AS name, '' AS floor, 1 AS display_order
  UNION ALL
  SELECT 'rotc-office' AS id, 'ROTC & SSG Building' AS building_name, 'ROTC OFFICE' AS name, '' AS floor, 2 AS display_order
  UNION ALL
  SELECT 'tech-ind-office' AS id, 'Technology Building' AS building_name, 'INDUSTRIAL TECHNOLOGY OFFICE' AS name, '' AS floor, 1 AS display_order
) AS seed JOIN buildings AS b ON b.name = seed.building_name;

INSERT INTO building_directory_staff (office_id, name, staff_rank, position, email, avatar, sort_order) VALUES
  ('acad-ed-dept', 'EDUCATION DEPT. HEAD (PLACEHOLDER)', 'Associate Professor', 'Head, Education Department', 'education@evsu.edu.ph', '', 1),
  ('acad-ed-dept', 'EDUCATION FACULTY 1 (PLACEHOLDER)', 'Assistant Professor I', 'Education Department', 'ed.faculty1@evsu.edu.ph', '', 2),
  ('acad-ed-dept', 'EDUCATION FACULTY 2 (PLACEHOLDER)', 'Instructor I', 'Education Department', 'ed.faculty2@evsu.edu.ph', '', 3),
  ('acad-ed-dept', 'EDUCATION DEPT. STAFF (PLACEHOLDER)', 'Administrative Staff', 'Department Support', 'ed.staff@evsu.edu.ph', '', 4),
  ('acad-qa', 'QA COORDINATOR (PLACEHOLDER)', 'Faculty / Coordinator', 'Quality Assurance & Accreditation Office', 'qa@evsu.edu.ph', '', 1),
  ('acad-qa', 'QA STAFF (PLACEHOLDER)', 'Administrative Staff', 'Accreditation Support', 'qa.staff@evsu.edu.ph', '', 2),
  ('acad-htm-dept', 'HTM DEPT. HEAD (PLACEHOLDER)', 'Assistant Professor', 'Head, Hotel & Tourism Management Department', 'htm@evsu.edu.ph', '', 1),
  ('acad-htm-dept', 'HTM FACULTY 1 (PLACEHOLDER)', 'Instructor I', 'H.T.M Department', 'htm.faculty1@evsu.edu.ph', '', 2),
  ('acad-ahms', 'AHMS OFFICER (PLACEHOLDER)', 'Faculty / Coordinator', 'AHMS Office', 'ahms@evsu.edu.ph', '', 1),
  ('acad-igp', 'IGP COORDINATOR (PLACEHOLDER)', 'Administrative Officer', 'Income Generating Projects Office', 'igp@evsu.edu.ph', '', 1),
  ('acad-director', 'CAMPUS DIRECTOR (PLACEHOLDER)', 'Professor / Campus Official', 'Campus Director', 'director@evsu.edu.ph', '', 1),
  ('acad-director', 'EXECUTIVE STAFF (PLACEHOLDER)', 'Administrative Staff', 'Campus Director''s Office', 'director.staff@evsu.edu.ph', '', 2),
  ('acad-hrmd', 'HRMD OFFICER (PLACEHOLDER)', 'Administrative Officer', 'Human Resource Management & Development', 'hrmd@evsu.edu.ph', '', 1),
  ('saso-main', 'SASO HEAD (PLACEHOLDER)', 'Faculty / Coordinator', 'Head, Student Affairs and Services Office', 'saso@evsu.edu.ph', '', 1),
  ('saso-main', 'SASO STAFF 1 (PLACEHOLDER)', 'Administrative Staff', 'Student Organizations & Welfare', 'saso.staff1@evsu.edu.ph', '', 2),
  ('itb-hrd', 'HRD OFFICER (PLACEHOLDER)', 'Administrative Officer', 'Human Resource & Development Office', 'hrd@evsu.edu.ph', '', 1),
  ('itb-hrd', 'HRD STAFF (PLACEHOLDER)', 'Administrative Staff', 'Personnel & Records', 'hrd.staff@evsu.edu.ph', '', 2),
  ('itb-cashier', 'CASHIERING OFFICER (PLACEHOLDER)', 'Administrative Officer', 'Cashiering & Disbursing Office', 'cashier@evsu.edu.ph', '', 1),
  ('itb-cashier', 'DISBURSING STAFF (PLACEHOLDER)', 'Administrative Staff', 'Collections & Receipts', 'cashier.staff@evsu.edu.ph', '', 2),
  ('itb-accounting', 'CAMPUS ACCOUNTANT (PLACEHOLDER)', 'Administrative Officer', 'Accounting Office', 'accounting@evsu.edu.ph', '', 1),
  ('itb-accounting', 'ACCOUNTING STAFF (PLACEHOLDER)', 'Administrative Staff', 'Student Ledgers & Billing', 'accounting.staff@evsu.edu.ph', '', 2),
  ('itb-it-faculty', 'ENGR. JOSEPH JAYMEL S. MORPOS', 'Assistant Professor I', 'Head, Information Technology Department', 'josephjaymel.morpos@evsu.edu.ph', '', 1),
  ('itb-it-faculty', 'PROF. MARC FRITZ Y. ASEO', 'Instructor I', 'Information Technology Department', 'marcfritz.aseo@evsu.edu.ph', '/assets/faculty_pics/marc-fritz-y-aseo-avatar.jpg', 2),
  ('itb-it-faculty', 'IT FACULTY MEMBER 2 (PLACEHOLDER)', 'Instructor I', 'Information Technology Department', 'it.faculty2@evsu.edu.ph', '', 3),
  ('itb-it-faculty', 'IT FACULTY MEMBER 3 (PLACEHOLDER)', 'Instructor I', 'Information Technology Department', 'it.faculty3@evsu.edu.ph', '', 4),
  ('itb-it-faculty', 'IT FACULTY MEMBER 4 (PLACEHOLDER)', 'Instructor I', 'Information Technology Department', 'it.faculty4@evsu.edu.ph', '', 5),
  ('lib-info-desk', 'LIBRARY DESK STAFF (PLACEHOLDER)', 'Library Staff', 'Information & Circulation Desk', 'library.desk@evsu.edu.ph', '', 1),
  ('lib-librarian', 'CHIEF LIBRARIAN (PLACEHOLDER)', 'Librarian', 'Campus Library', 'library@evsu.edu.ph', '', 1),
  ('bmb-clinic', 'UNIVERSITY NURSE / PHYSICIAN (PLACEHOLDER)', 'Health Services Personnel', 'University Clinic', 'clinic@evsu.edu.ph', '', 1),
  ('bmb-ipdo', 'IPDO COORDINATOR (PLACEHOLDER)', 'Administrative Officer', 'Institutional Planning & Development Office', 'ipdo@evsu.edu.ph', '', 1),
  ('bmb-bac', 'BAC SECRETARIAT HEAD (PLACEHOLDER)', 'Administrative Staff', 'Bids and Awards Committee Secretariat', 'bac@evsu.edu.ph', '', 1),
  ('bmb-spo', 'SPO ADVISER (PLACEHOLDER)', 'Faculty Adviser', 'Student Publication Office', 'spo@evsu.edu.ph', '', 1),
  ('rotc-ssg', 'SSG ADVISER (PLACEHOLDER)', 'Faculty Adviser', 'Supreme Student Government Office', 'ssg@evsu.edu.ph', '', 1),
  ('rotc-office', 'ROTC COMMANDANT (PLACEHOLDER)', 'ROTC Officer', 'ROTC Unit', 'rotc@evsu.edu.ph', '', 1),
  ('tech-ind-office', 'IND. TECH. DEPT. HEAD (PLACEHOLDER)', 'Assistant Professor', 'Head, Industrial Technology Department', 'indtech@evsu.edu.ph', '', 1),
  ('tech-ind-office', 'IND. TECH. FACULTY 1 (PLACEHOLDER)', 'Instructor I', 'Industrial Technology Department', 'indtech.faculty1@evsu.edu.ph', '', 2);

UPDATE building_directory_staff
SET specializations = JSON_ARRAY('Computer Programming', 'Networking'),
    education = JSON_ARRAY(
      'Master of Science in Information Technology 18 units (Present)',
      'Bachelor of Science in Information Technology'
    )
WHERE office_id = 'itb-it-faculty'
  AND email = 'marcfritz.aseo@evsu.edu.ph';
