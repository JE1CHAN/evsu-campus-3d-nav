USE evsu_navigator;

UPDATE buildings SET description = 'Houses the campus Library on the 2nd floor, with reading areas, books and quiet study spaces for students.' WHERE spline_object_name = 'building_library' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Student Affairs and Services Office. Handles student services, activities and welfare.' WHERE spline_object_name = 'building_saso' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Older technology building with classrooms and workshops for technical subjects.' WHERE spline_object_name = 'building_old_technology' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Covered gymnasium for sports, physical education classes and school events.' WHERE spline_object_name = 'building_gym' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Campus canteen where students and staff can buy meals and snacks.' WHERE spline_object_name = 'building_canteen' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Classrooms and offices for the business and management programs.' WHERE spline_object_name = 'building_business_management' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Houses the IT department and computer laboratories. The Campus Registrar and Cashiering and Disbursing Office are on the Ground Floor.' WHERE spline_object_name = 'building_it' AND (description IS NULL OR description = '' OR description = 'Houses the computer laboratories and the IT department classrooms and offices.');
UPDATE buildings SET description = 'Office for the research, development and extension activities of the campus.' WHERE spline_object_name = 'building_research_development' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Main academic building with lecture classrooms for different programs.' WHERE spline_object_name = 'building_academic' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Office of the Campus Administrator.' WHERE spline_object_name = 'building_admin' AND (description IS NULL OR description = '' OR description = 'Administrative offices of the campus, including the registrar and the cashier.');
UPDATE buildings SET description = 'Classrooms and workshops for the technology programs.' WHERE spline_object_name = 'building_technology' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Offices of the ROTC unit and the Supreme Student Government.' WHERE spline_object_name = 'building_rotc_ssg' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Office that keeps in touch with alumni and handles alumni affairs.' WHERE spline_object_name = 'building_alumni_office' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Security post of the campus guards, near the entrance.' WHERE spline_object_name = 'building_guardhouse' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Open stage used for programs, performances and school events.' WHERE spline_object_name = 'building_stage' AND (description IS NULL OR description = '');
UPDATE buildings SET description = 'Office of the maintenance staff who handle campus repairs and upkeep.' WHERE spline_object_name = 'building_maintenance_office' AND (description IS NULL OR description = '');

-- Check: all 16 rows should show a description.
SELECT name, description FROM buildings ORDER BY name;