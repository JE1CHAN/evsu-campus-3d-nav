-- =====================================================================
-- Real EVSU-OC building list (names taken from the Unity project's object names)
-- Run in MySQL:   USE evsu_navigator;   then   SOURCE seed_real_buildings.sql;
--
-- WARNING: this DELETES the sample faculty, rooms and buildings from seed.sql.
--          (search_logs and trending_faqs are NOT touched.)
-- TODO(team): confirm every official name (e.g. what "SASO" stands for) and fill
--             in descriptions, rooms and faculty from real campus data.
-- The object names (2nd column) must match the 3D model EXACTLY.
-- =====================================================================
USE evsu_navigator;

DELETE FROM faculty;
DELETE FROM rooms;
DELETE FROM buildings;

INSERT INTO buildings (name, spline_object_name, description) VALUES
 ('Library',                         'building_library',              NULL),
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
