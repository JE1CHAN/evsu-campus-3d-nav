USE evsu_navigator;

UPDATE buildings SET description = 'Campus library with reading areas, books and quiet study spaces for students.' WHERE spline_object_name = 'building_library';
UPDATE buildings SET description = 'Student Affairs and Services Office. Handles student services, activities and welfare.' WHERE spline_object_name = 'building_saso';
UPDATE buildings SET description = 'Older technology building with classrooms and workshops for technical subjects.' WHERE spline_object_name = 'building_old_technology';
UPDATE buildings SET description = 'Covered gymnasium for sports, physical education classes and school events.' WHERE spline_object_name = 'building_gym';
UPDATE buildings SET description = 'Campus canteen where students and staff can buy meals and snacks.' WHERE spline_object_name = 'building_canteen';
UPDATE buildings SET description = 'Classrooms and offices for the business and management programs.' WHERE spline_object_name = 'building_business_management';
UPDATE buildings SET description = 'Houses the computer laboratories and the IT department classrooms and offices.' WHERE spline_object_name = 'building_it';
UPDATE buildings SET description = 'Office for the research, development and extension activities of the campus.' WHERE spline_object_name = 'building_research_development';
UPDATE buildings SET description = 'Main academic building with lecture classrooms for different programs.' WHERE spline_object_name = 'building_academic';
UPDATE buildings SET description = 'Administrative offices of the campus, including the registrar and the cashier.' WHERE spline_object_name = 'building_admin';
UPDATE buildings SET description = 'Classrooms and workshops for the technology programs.' WHERE spline_object_name = 'building_technology';
UPDATE buildings SET description = 'Offices of the ROTC unit and the Supreme Student Government.' WHERE spline_object_name = 'building_rotc_ssg';
UPDATE buildings SET description = 'Office that keeps in touch with alumni and handles alumni affairs.' WHERE spline_object_name = 'building_alumni_office';
UPDATE buildings SET description = 'Security post of the campus guards, near the entrance.' WHERE spline_object_name = 'building_guardhouse';
UPDATE buildings SET description = 'Open stage used for programs, performances and school events.' WHERE spline_object_name = 'building_stage';
UPDATE buildings SET description = 'Office of the maintenance staff who handle campus repairs and upkeep.' WHERE spline_object_name = 'building_maintenance_office';

-- Check: all 16 rows should show a description.
SELECT name, description FROM buildings ORDER BY name;