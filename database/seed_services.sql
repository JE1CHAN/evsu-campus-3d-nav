-- =====================================================================
-- Seed the supplied EVSU-OC office directory, services, and clearance guide.
-- Confirm hours, locations, fees, and procedural requirements with campus
-- offices before presenting this information as official.
--
-- Building links resolve by building name, not numeric ID. Offices without
-- a confidently matching building remain unmapped (building_id = NULL).
-- Existing databases: run migrate_office_half_hours.sql first (4:30 PM is 16.5).
-- Safe to rerun: replaces the seeded office slugs and the clearance guide.
-- Run after schema.sql and after seeding buildings:
--   mysql -u root -p evsu_navigator < database/seed_services.sql
-- =====================================================================
USE evsu_navigator;
SET NAMES utf8mb4;

START TRANSACTION;

DELETE FROM service_guides
WHERE slug IN ('clearance', 'mock-clearance');
DELETE FROM offices
WHERE slug IN (
  'registrar', 'saso', 'cashier', 'library', 'department', 'clinic',
  'mock-registrar', 'mock-cashier', 'mock-library', 'mock-saso'
);

INSERT INTO offices (
  slug, name, category, what_it_does, hours_label, open_hour, close_hour,
  open_days, room_or_floor, building_id, sort_order
)
SELECT
  seed.slug,
  seed.name,
  seed.category,
  seed.what_it_does,
  seed.hours_label,
  seed.open_hour,
  seed.close_hour,
  seed.open_days,
  seed.room_or_floor,
  buildings.id,
  seed.sort_order
FROM (
  SELECT
    'registrar' AS slug,
    'Office of the Campus Registrar' AS name,
    'records' AS category,
    'Handles enrollment records, Official Transcript of Records (TOR), Certificate of Grades, honorable dismissal, and final clearance validation.' AS what_it_does,
    'Mon–Fri · 8:00 AM – 5:00 PM (No noon break)' AS hours_label,
    8 AS open_hour,
    17 AS close_hour,
    '1,2,3,4,5' AS open_days,
    'Ground Floor, Registrar Windows 1–4' AS room_or_floor,
    1 AS sort_order,
    'IT Building' AS building_name
  UNION ALL SELECT
    'saso',
    'Student Affairs and Services Office (SASO)',
    'student_services',
    'Oversees student organizations, scholarship processing, ID validation, Certificate of Good Moral Character, and student clearance signing.',
    'Mon–Fri · 8:00 AM – 5:00 PM',
    8,
    17,
    '1,2,3,4,5',
    '1st Floor, Student Services Wing, Room 102',
    2,
    'SASO Building'
  UNION ALL SELECT
    'cashier',
    'Cashier & Accounting Office',
    'finance',
    'Processes tuition/fee assessments, miscellaneous payments, official receipts, and financial account clearance.',
    'Mon–Fri · 8:00 AM – 4:30 PM',
    8,
    16.5,
    '1,2,3,4,5',
    'Ground Floor, Cashier Windows',
    3,
    'IT Building'
  UNION ALL SELECT
    'library',
    'Campus Library',
    'academics',
    'Provides book borrowing, thesis/research archives, reading rooms, and library accountability clearance.',
    'Mon–Fri · 8:00 AM – 5:00 PM',
    8,
    17,
    '1,2,3,4,5',
    '2nd Floor, Main Reading Hall',
    4,
    'LGU Building'
  UNION ALL SELECT
    'department',
    'Department / College Dean''s Office',
    'academics',
    'Issues academic advising, subject crediting, shifting/adding forms, and department-level clearance endorsement.',
    'Mon–Fri · 8:00 AM – 5:00 PM',
    8,
    17,
    '1,2,3,4,5',
    'Department Faculty Room',
    5,
    'Academic Building'
  UNION ALL SELECT
    'clinic',
    'Campus Medical & Dental Clinic',
    'student_services',
    'Conducts student physical exams, first aid, medical certificates for enrollment/intramurals, and health clearance.',
    'Mon–Fri · 8:00 AM – 5:00 PM',
    8,
    17,
    '1,2,3,4,5',
    'Ground Floor, Clinic Room',
    6,
    'Business Management Building'
) AS seed
LEFT JOIN buildings ON buildings.name = seed.building_name;

INSERT INTO office_services (
  office_id, title, description, requirements_json, processing_time, fee_note, sort_order
)
SELECT offices.id, seed.title, seed.description, seed.requirements_json,
       seed.processing_time, seed.fee_note, seed.sort_order
FROM (
  SELECT
    'registrar' AS office_slug,
    'Student Clearance Final Submission' AS title,
    'Final stamping and recording of your completed semestral or graduating clearance.' AS description,
    '["Accomplished Student Clearance Form with all required signatures", "Validated EVSU Student ID", "Latest Certificate of Registration (COR)"]' AS requirements_json,
    '10–15 mins' AS processing_time,
    'Free' AS fee_note,
    1 AS sort_order
  UNION ALL SELECT
    'registrar',
    'Transcript of Records (TOR) & Certifications',
    'Request certified copies of grades, enrollment certificates, or official TOR.',
    '["Accomplished Request Slip from Registrar Window", "Fully signed Student Clearance", "Valid Student ID or Government ID", "Official Receipt from Cashier"]',
    '3–5 working days',
    'Paid at Cashier',
    2
  UNION ALL SELECT
    'saso',
    'Certificate of Good Moral Character',
    'Required for scholarships, OJT deployment, transfer, or board applications.',
    '["Validated EVSU Student ID", "Latest Certificate of Registration (COR)", "SASO Request Form", "Official Receipt (if applicable)"]',
    '1–2 working days',
    'Verify fee at SASO',
    1
  UNION ALL SELECT
    'saso',
    'SASO Clearance & Organization Sign-off',
    'Verifies zero pending disciplinary or student organization accountabilities.',
    '["Student Clearance Form", "Validated EVSU Student ID", "Org / Club clearance slip (for officers & members)"]',
    '10–15 mins',
    'Free',
    2
  UNION ALL SELECT
    'cashier',
    'Financial Account Clearance & Payment',
    'Clears pending tuition, laboratory, or miscellaneous balances and issues official receipts.',
    '["Student Clearance Form", "Student ID Number / Assessment Form", "Previous Official Receipts (if reconciling balance)"]',
    '15–30 mins',
    'Depends on balance',
    1
  UNION ALL SELECT
    'library',
    'Library Clearance Sign-off',
    'Confirms all borrowed books and materials have been returned with no overdue fines.',
    '["Student Clearance Form", "Library Card / Validated Student ID"]',
    '5–10 mins',
    'Free (unless overdue)',
    1
  UNION ALL SELECT
    'department',
    'Department & Program Chair Clearance',
    'Verifies lab equipment return, academic requirements, and department sign-off.',
    '["Student Clearance Form", "Validated Student ID", "Lab / Equipment Return Slip (if enrolled in lab courses)"]',
    '10–20 mins',
    'Free',
    1
  UNION ALL SELECT
    'clinic',
    'Medical Clearance & Certificate',
    'Physical exam sign-off for enrollment, OJT, or campus athletics.',
    '["Validated Student ID", "Previous Medical Record / Chest X-Ray (if required for OJT)"]',
    '15–30 mins',
    'Free for enrolled students',
    1
) AS seed
JOIN offices ON offices.slug = seed.office_slug;

INSERT INTO service_guides (slug, question_title, summary, steps_json)
VALUES (
  'clearance',
  'How do I get a clearance?',
  'Complete your EVSU-OCC student clearance in 5 stops. Follow this order to avoid backtracking across campus.',
  '[{"step":1,"office_slug":"department","title":"Pick up form & get Department sign-off","action":"Get your clearance form (or download from student portal) and have your Instructor / Lab-in-Charge and Department Head sign.","bring":["Validated EVSU Student ID","Lab / Equipment Return Slip (if applicable)"]},{"step":2,"office_slug":"library","title":"Clear Library accountabilities","action":"Present your clearance form at the circulation desk to confirm zero unreturned books.","bring":["Student Clearance Form","Library Card or Student ID"]},{"step":3,"office_slug":"saso","title":"Secure SASO & Organization clearance","action":"Submit your form at SASO for student services, scholarship, and student organization verification.","bring":["Student Clearance Form","Org clearance slip (if applicable)"]},{"step":4,"office_slug":"cashier","title":"Verify zero balance at Accounting / Cashier","action":"Have your student ledger checked and settle any pending laboratory or miscellaneous fees.","bring":["Student Clearance Form","Previous Official Receipts (if any)"]},{"step":5,"office_slug":"registrar","title":"Submit completed clearance to Registrar","action":"Turn in the fully signed form at your assigned program window for final recording and claim stub.","bring":["Fully signed Clearance Form","Latest COR","Validated Student ID"]}]'
);

COMMIT;
