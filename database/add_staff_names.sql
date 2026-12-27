-- Replace placeholder staff with the names on the EVSU Ormoc website, without reseeding campus data.
-- Source: https://ormoc.evsu.edu.ph/ faculty listings 2, 3, 5, 6 and the office pages (read 2026-12-27).
-- Run after seed_real_buildings.sql. Safe to rerun: people already in an office are kept as they are,
-- but anyone since deleted on the admin page is added again.
-- Emails are left empty on purpose. Placeholders the website names nobody for stay in place.
USE evsu_navigator;
-- Keeps the Ñ in names intact when the client defaults to another character set, as on Windows.
SET NAMES utf8mb4;

-- Offices the directory did not have yet.
INSERT INTO building_directory_offices (id, building_id, name, floor, sort_order)
SELECT seed.id, b.id, seed.name, '', seed.sort_order
FROM (
  SELECT 'bmb-business-dept' AS id, 'building_business_management' AS object_name, 'Business and Management Department Office' AS name, 5 AS sort_order
  UNION ALL SELECT 'rd-main', 'building_research_development', 'Research and Development Office', 1
  UNION ALL SELECT 'admin-finance', 'building_admin', 'Administrative and Finance Services', 1
  UNION ALL SELECT 'alumni-main', 'building_alumni_office', 'Alumni Relations and Affairs Office', 1
) AS seed
JOIN buildings AS b ON b.spline_object_name = seed.object_name
WHERE NOT EXISTS (SELECT 1 FROM building_directory_offices AS o WHERE o.id = seed.id);

DROP TEMPORARY TABLE IF EXISTS new_staff;
CREATE TEMPORARY TABLE new_staff (
  office_id  VARCHAR(64)  NOT NULL,
  name       VARCHAR(150) NOT NULL,
  staff_rank VARCHAR(120) NULL,
  position   VARCHAR(200) NULL,
  sort_order INT NOT NULL
);

INSERT INTO new_staff (office_id, name, staff_rank, position, sort_order) VALUES
  -- Academic Building
  ('acad-director', 'DR. MARICEL A. GOMEZ', 'Associate Professor V', 'Director, EVSU Ormoc Campus', 1),
  ('acad-director', 'MS. NIKKA M. DOMANILLO', NULL, 'Executive Assistant to the Campus Director', 2),
  ('acad-director', 'MS. CHERLY T. HERNANDEZ', 'Admin Aide VI', 'Office of the Campus Director', 3),
  ('acad-director', 'MS. MARY JANE L. VILLANUEVA', 'Admin Aide I', 'Office of the Campus Director', 4),
  ('acad-director', 'MR. ALBERN NATHANIEL C. BARBAC', 'Admin Aide I', 'Office of the Campus Director', 5),
  ('acad-igp', 'ENGR. JUDE ALEXES M. RAMAS', 'Associate Professor II', 'Head, IGP Office', 1),
  ('acad-htm-dept', 'PROF. MARY ANN B. OSORES', 'Instructor II', 'BSHM Program Coordinator', 1),
  ('acad-ed-dept', 'DR. BEATRICE D. MABITAD', 'Professor II', 'Head, Teacher Education Department', 1),
  ('acad-ed-dept', 'PROF. MA. FLORDELIS L. ARNOSA', 'Instructor I', 'Teacher Education Department', 5),
  ('acad-ed-dept', 'PROF. JOSHUA T. ARRADAZA', 'Part-time Faculty', 'Teacher Education Department', 6),
  ('acad-ed-dept', 'PROF. MARY GRACE V. AURE', 'Part-time Faculty', 'Teacher Education Department', 7),
  ('acad-ed-dept', 'DR. GLENDA M. BARQUIN', 'Assistant Professor IV', 'BEED Coordinator', 8),
  ('acad-ed-dept', 'PROF. MARIMEL P. CAAGAY', 'Part-time Faculty', 'Teacher Education Department', 9),
  ('acad-ed-dept', 'DR. ARNIE M. CADIENTE', 'Associate Professor I', 'BTVTED Program Coordinator', 10),
  ('acad-ed-dept', 'PROF. REYMON N. CIELO', 'Instructor I', 'Teacher Education Department', 11),
  ('acad-ed-dept', 'PROF. CAROLINA P. CODILLA', 'Part-time Faculty', 'Teacher Education Department', 12),
  ('acad-ed-dept', 'PROF. KATRINA A. FENIX', 'Part-time Lecturer', 'Teacher Education Department', 13),
  ('acad-ed-dept', 'PROF. HYACINTH T. GALLARDE', 'Instructor III', 'BSEd Math Coordinator', 14),
  ('acad-ed-dept', 'PROF. LINDSAY T. HERNANDEZ', 'Part-time Faculty', 'Teacher Education Department', 15),
  ('acad-ed-dept', 'PROF. ELBE C. LAO', 'Part-time Faculty', 'Teacher Education Department', 16),
  ('acad-ed-dept', 'PROF. FELISA D. LASAGA', 'Part-time Faculty', 'Teacher Education Department', 17),
  ('acad-ed-dept', 'PROF. JOEL D. MARAVILES', 'Instructor III', 'Teacher Education Department', 18),
  ('acad-ed-dept', 'PROF. RONEL P. MAS', 'Part-time Lecturer', 'Teacher Education Department', 19),
  ('acad-ed-dept', 'DR. JEFFRY V. OCAY', 'Professor IV', 'Teacher Education Department', 20),
  ('acad-ed-dept', 'DR. CHARLENE C. PITA', 'Instructor I', 'Guidance Designate', 21),
  ('acad-ed-dept', 'PROF. WILSON A. POGOSA JR.', 'Instructor I', 'Teacher Education Department', 22),
  ('acad-ed-dept', 'PROF. MAYBELLE C. RICOTE', 'Instructor I', 'BTVTED-FSM OJT Coordinator', 23),
  ('acad-ed-dept', 'PROF. KELLY CAMERON C. RODRIGUEZ', 'Part-time Lecturer', 'Teacher Education Department', 24),
  ('acad-ed-dept', 'PROF. GENESIS M. ROSALES', 'Part-time Lecturer', 'Teacher Education Department', 25),
  ('acad-ed-dept', 'PROF. CHERYL B. SABAL', 'Instructor III', 'Teacher Education Department', 26),
  ('acad-ed-dept', 'PROF. SONNYMON A. SOBREVILLA', 'Part-time Faculty', 'Teacher Education Department', 27),
  ('acad-ed-dept', 'DR. GUILLERMO M. SODOMIA', 'Associate Professor V', 'SIPP Coordinator; BPED Program Coordinator', 28),
  ('acad-ed-dept', 'PROF. JOFFER JETT C. ZAMORA', 'Part-time Lecturer', 'Teacher Education Department', 29),
  -- SASO Building
  ('saso-main', 'DR. JOERGEN T. ARRADAZA JR.', 'Assistant Professor II', 'Head, Student Affairs and Services Office', 1),
  ('saso-sports', 'PROF. FRANZ MARTIN S. CALLANO', 'Instructor I', 'Sports Development Coordinator', 1),
  -- IT Building
  ('itb-it-faculty', 'DR. CHERRY C. BERTULFO', 'Part-time Faculty', 'Information Technology Department', 3),
  ('itb-it-faculty', 'PROF. EDWARD B. BERTULFO', 'Instructor I', 'Information Technology Department', 4),
  ('itb-it-faculty', 'PROF. JAIME S. CONDES', 'Part-time Faculty', 'Information Technology Department', 5),
  ('itb-it-faculty', 'PROF. BRIX U. CONTRIDAS', 'Part-time Faculty', 'Information Technology Department', 6),
  ('itb-it-faculty', 'PROF. AVIGAIL M. HERMOSILLA', 'Part-time Faculty', 'Information Technology Department', 7),
  ('itb-it-faculty', 'PROF. MA. JOHARA V. JUSTIMBASTE', 'Part-time Faculty', 'Information Technology Department', 8),
  ('itb-it-faculty', 'PROF. JOTHAM P. LOPEZ', 'Part-time Faculty', 'Information Technology Department', 9),
  ('itb-it-faculty', 'PROF. POL A. MIRO', 'Instructor I', 'Information Technology Department', 10),
  ('itb-it-faculty', 'PROF. WILFERD JUDE S. PERANTE', 'Assistant Professor I', 'Head, Property Management Officer', 11),
  ('itb-it-faculty', 'PROF. RESTHY B. QUINTO', 'Part-time Faculty', 'Information Technology Department', 12),
  ('itb-it-faculty', 'PROF. CHITO ANTONIO A. RALLOS', 'Part-time Faculty', 'Information Technology Department', 13),
  ('itb-it-faculty', 'PROF. LEO RITCHE M. TUGONON', 'Part-time Faculty', 'Information Technology Department', 14),
  ('itb-it-faculty', 'MR. JOHN PAUL T. BOBES', 'Admin Aide I', 'Information Technology Department', 15),
  ('itb-it-faculty', 'MS. ROSE BELLE D. ESOLANA', 'Admin Aide I', 'Information Technology Department', 16),
  ('itb-registrar', 'PROF. JOANAH R. BENITEZ', 'Instructor II', 'Registrar Designate', 1),
  ('itb-cashier', 'MS. SARA JANE C. ENDRIANO', NULL, 'Head, Cashier and Disbursing Office', 1),
  ('itb-cashier', 'MS. MA. CHIN O. BACALSO', 'Admin Aide I', 'Cashier and Disbursing Office', 2),
  ('itb-cashier', 'MS. MERCEDITA R. ESTILLORE', 'Admin Aide I', 'Cashier and Disbursing Office', 3),
  ('itb-cashier', 'MS. JESSA ISABEL A. ORAYLE', 'Admin Aide I', 'Cashier and Disbursing Office', 4),
  ('itb-cashier', 'MS. ROWENA E. TICALA', 'Admin Aide I', 'Cashier and Disbursing Office', 5),
  ('itb-accounting', 'PROF. ANGELA M. COQUILLA', 'Instructor I', 'Accountant Designate', 1),
  ('itb-accounting', 'MS. GERALYN L. ORACION', 'Admin Aide I', 'Accounting Office', 2),
  ('itb-accounting', 'MS. ANALYN D. BOJOS', 'Admin Aide I', 'Accounting Office', 3),
  -- Library
  ('lib-librarian', 'PROF. ROMULO JOSEPH M. JEREZA, IV', 'Instructor I', 'Librarian Designate', 1),
  -- Business Management Building
  ('bmb-business-dept', 'PROF. LYRA C. RODRIGUEZ', 'Instructor II', 'Head, Business and Management Department', 1),
  ('bmb-business-dept', 'PROF. ROXY C. BANDEJO', 'Instructor I', 'Coordinator, Culture & the Arts', 2),
  ('bmb-business-dept', 'PROF. ROGELIO D. BASAS', 'Assistant Professor I', 'OJT Coordinator', 3),
  ('bmb-business-dept', 'DR. GENELYN M. CALZADA', 'Assistant Professor III', 'Business and Management Department', 4),
  ('bmb-business-dept', 'PROF. JOSE R. CAUNTE JR.', 'Part-time Faculty', 'Business and Management Department', 5),
  ('bmb-business-dept', 'PROF. EVA MAE T. CUYOS', 'Part-time Faculty', 'Business and Management Department', 6),
  ('bmb-business-dept', 'DR. CLERY SHELLANEI O. NICOLAS', 'Instructor I', 'BSHM Gender and Development Coordinator', 7),
  ('bmb-business-dept', 'PROF. RHODERICK L. OMEGA', 'Part-time Faculty', 'Business and Management Department', 8),
  ('bmb-business-dept', 'PROF. SASHI DARREL SEGUIDO', 'Part-time Faculty', 'Business and Management Department', 9),
  ('bmb-business-dept', 'PROF. BONARD B. TORRES', 'Instructor I', 'BSHM Extension Coordinator', 10),
  ('bmb-business-dept', 'PROF. ALVIJEAN S. WETI', 'Instructor I', 'Business and Management Department', 11),
  ('bmb-business-dept', 'MR. JEFF MARMITA', 'Admin Aide I', 'Business and Management Department', 12),
  ('bmb-clinic', 'PROF. JOSEPH T. GUDELOS', 'Instructor I', 'Nurse Designate', 1),
  ('bmb-clinic', 'DINA C. CAPALA', NULL, 'Clinic Nurse', 2),
  ('bmb-ipdo', 'ENGR. PHOEBE S. LANZADERAS', 'Instructor I', 'Coordinator, IPDO', 1),
  ('bmb-ipdo', 'MS. FATIMA L. ABDULLAH', 'Admin Aide I', 'Institutional Planning and Development Office', 2),
  ('bmb-ipdo', 'MS. CLAIRE C. SABANGAN', 'Admin Aide I', 'Institutional Planning and Development Office', 3),
  ('bmb-bac', 'PROF. JULITO F. ACEBRON', 'Instructor I', 'Head, BAC Secretariat', 1),
  ('bmb-spo', 'PROF. CHARO D. ANGELIO', 'Instructor I', 'Adviser, Student Publication Office', 1),
  ('bmb-spo', 'PROF. GEORGINA ORBETA', NULL, 'Adviser, Student Publication Office', 2),
  -- Technology Building
  ('tech-ind-office', 'PROF. ALAN REYNALDO E. MABITAD', 'Instructor III', 'Head, Industrial Technology Department', 1),
  ('tech-ind-office', 'PROF. GILBERT ANTHONY O. ABAÑO', 'Assistant Professor III', 'Industrial Technology Department', 2),
  ('tech-ind-office', 'PROF. ERIC MARTIN A. ALESNA', 'Part-time Faculty', 'Industrial Technology Department', 3),
  ('tech-ind-office', 'PROF. JESIEL T. ARCILLAS', 'Instructor I', 'Industrial Technology Department', 4),
  ('tech-ind-office', 'PROF. CULLEN T. AURORA', 'Part-time Faculty', 'Industrial Technology Department', 5),
  ('tech-ind-office', 'PROF. LOLITA C. BADILLA', 'Assistant Professor III', 'Industrial Technology Department', 6),
  ('tech-ind-office', 'PROF. MARY JOY B. BALTONADO', 'Associate Professor IV', 'BAC Chairman; Culinary Arts Program, NSTP and OJT Coordinator', 7),
  ('tech-ind-office', 'PROF. DIONISIO S. CECILIO JR.', 'Instructor I', 'Program Coordinator, Electronics; OJT Coordinator', 8),
  ('tech-ind-office', 'PROF. BRIX U. CONTRIDAS', 'Part-time Faculty', 'Industrial Technology Department', 9),
  ('tech-ind-office', 'PROF. JULIUS CAESAR S. DECENA', 'Part-time Faculty', 'Industrial Technology Department', 10),
  ('tech-ind-office', 'PROF. JABBAR T. DIBAROSAN', 'Part-time Faculty', 'Industrial Technology Department', 11),
  ('tech-ind-office', 'PROF. ZANDRO T. FLORES', 'Part-time Faculty', 'Industrial Technology Department', 12),
  ('tech-ind-office', 'PROF. ANALYN A. GARCIA', 'Part-time Faculty', 'Industrial Technology Department', 13),
  ('tech-ind-office', 'PROF. ROSITA D. LARIOSA', 'Instructor I', 'Coordinator, Gender and Development', 14),
  ('tech-ind-office', 'PROF. SHAINA MAE C. OMPAD', 'Part-time Faculty', 'Industrial Technology Department', 15),
  ('tech-ind-office', 'PROF. ARNEIL G. PEPITO', 'Instructor I', 'Industrial Technology Department', 16),
  ('tech-ind-office', 'PROF. ALBERT PEREZ', 'Part-time Faculty', 'Industrial Technology Department', 17),
  ('tech-ind-office', 'PROF. LORRAINE D. TAYPA', 'Part-time Faculty', 'Industrial Technology Department', 18),
  -- Research & Development, Administration and Alumni buildings
  ('rd-main', 'DR. JERECO JIMS J. AGAPITO', 'Instructor I', 'Head, Research and Development', 1),
  ('admin-finance', 'DR. RICHARD P. IMPAS', NULL, 'Head, Administrative and Finance Services', 1),
  ('alumni-main', 'PROF. GLENN MAR JESS C. BALTONADO', 'Instructor I', 'Coordinator, Alumni Relations and Affairs', 1);

START TRANSACTION;

-- The join skips an office that was deleted on the admin page instead of failing the whole script.
INSERT INTO building_directory_staff (office_id, name, staff_rank, position, email, avatar, sort_order)
SELECT n.office_id, n.name, n.staff_rank, n.position, '', '', n.sort_order
FROM new_staff AS n
JOIN building_directory_offices AS o ON o.id = n.office_id
WHERE NOT EXISTS (
  SELECT 1 FROM building_directory_staff AS s WHERE s.office_id = n.office_id AND s.name = n.name
);

DELETE FROM building_directory_staff WHERE name IN (
  'EDUCATION DEPT. HEAD (PLACEHOLDER)', 'EDUCATION FACULTY 1 (PLACEHOLDER)', 'EDUCATION FACULTY 2 (PLACEHOLDER)',
  'HTM DEPT. HEAD (PLACEHOLDER)', 'HTM FACULTY 1 (PLACEHOLDER)', 'IGP COORDINATOR (PLACEHOLDER)',
  'CAMPUS DIRECTOR (PLACEHOLDER)', 'EXECUTIVE STAFF (PLACEHOLDER)', 'SASO HEAD (PLACEHOLDER)',
  'CASHIERING OFFICER (PLACEHOLDER)', 'DISBURSING STAFF (PLACEHOLDER)', 'CAMPUS ACCOUNTANT (PLACEHOLDER)',
  'ACCOUNTING STAFF (PLACEHOLDER)', 'IT FACULTY MEMBER 2 (PLACEHOLDER)', 'IT FACULTY MEMBER 3 (PLACEHOLDER)',
  'IT FACULTY MEMBER 4 (PLACEHOLDER)', 'CHIEF LIBRARIAN (PLACEHOLDER)', 'UNIVERSITY NURSE / PHYSICIAN (PLACEHOLDER)',
  'IPDO COORDINATOR (PLACEHOLDER)', 'BAC SECRETARIAT HEAD (PLACEHOLDER)', 'SPO ADVISER (PLACEHOLDER)',
  'IND. TECH. DEPT. HEAD (PLACEHOLDER)', 'IND. TECH. FACULTY 1 (PLACEHOLDER)'
);

COMMIT;
DROP TEMPORARY TABLE new_staff;

-- Check: placeholders still waiting for a real name (11 on a fresh setup).
SELECT office_id, name FROM building_directory_staff WHERE name LIKE '%(PLACEHOLDER)%' ORDER BY office_id;
