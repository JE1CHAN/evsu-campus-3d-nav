-- Rename the Library building to "LGU Building" and place the Library on its 2nd floor.
-- For existing databases; the seed files already have this. Run it before rerunning seed_services.sql.
-- Safe to rerun: once the Library entry exists, only the floor correction below still applies, so other admin page edits are kept.
-- spline_object_name stays 'building_library': it links the building to the 3D model and the walking routes.
USE evsu_navigator;
SET NAMES utf8mb4;

START TRANSACTION;

SET @library_building = (SELECT id FROM buildings WHERE spline_object_name = 'building_library');
SET @first_run = NOT EXISTS (SELECT 1 FROM building_directory_offices WHERE id = 'lib-main');

UPDATE buildings
SET name = 'LGU Building'
WHERE id = @library_building AND @first_run;

-- A description written on the admin page is left alone.
UPDATE buildings
SET description = 'Houses the campus Library on the 2nd floor, with reading areas, books and quiet study spaces for students.'
WHERE id = @library_building AND @first_run
  AND (description IS NULL OR description IN (
    '',
    'Campus library with reading areas, books and quiet study spaces for students.',
    'Campus library with reading areas and a study room.'
  ));

-- Only the Library is upstairs. The first version of this file moved these three to the 2nd floor too; put them back.
UPDATE building_directory_offices
SET floor = '1st Floor'
WHERE id IN ('lib-info-desk', 'lib-librarian') AND building_id = @library_building AND floor = '2nd Floor';

UPDATE building_directory_rooms
SET floor = '1st Floor'
WHERE name = 'Electronic Room' AND building_id = @library_building AND floor = '2nd Floor';

INSERT INTO building_directory_offices (id, building_id, name, floor, sort_order)
SELECT 'lib-main', @library_building, 'Library', '2nd Floor', 0
FROM DUAL
WHERE @library_building IS NOT NULL AND @first_run;

COMMIT;

-- Check: LGU Building, with the Library on the 2nd Floor and the other two offices on the 1st.
SELECT b.name AS building, o.name AS office, o.floor
FROM buildings AS b
JOIN building_directory_offices AS o ON o.building_id = b.id
WHERE b.spline_object_name = 'building_library'
ORDER BY o.sort_order;
