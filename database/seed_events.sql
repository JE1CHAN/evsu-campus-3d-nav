-- =====================================================================
-- Tentative sample bulletin entries.
-- Safe to rerun; building links resolve by name instead of assuming IDs.
-- Run after schema.sql and after seeding the buildings table:
--   mysql -u root -p evsu_navigator < database/seed_events.sql
-- =====================================================================
USE evsu_navigator;

INSERT INTO events (
  title, category, starts_at, ends_at, venue_label, building_id,
  description, organizer, status, source
)
SELECT
  seed.title,
  seed.category,
  seed.starts_at,
  seed.ends_at,
  seed.venue_label,
  buildings.id,
  seed.description,
  'SASO',
  'tentative',
  'local'
FROM (
  SELECT
    'General Student Orientation & Organization Fair' AS title,
    'event' AS category,
    '2026-12-08 08:30:00' AS starts_at,
    '2026-12-08 16:00:00' AS ends_at,
    'EVSU Covered Court' AS venue_label,
    'Gym' AS building_name,
    'Mandatory assembly for freshmen and student organization booth fair hosted by SASO.' AS description
  UNION ALL SELECT
    'Scholarship Renewal & Document Verification',
    'announcement',
    '2026-12-10 09:00:00',
    '2026-12-12 17:00:00',
    'Student Affairs Office, Admin Building',
    'Administration Building',
    'Bring validated COR and grade slip. Schedule subject to final SASO confirmation.'
  UNION ALL SELECT
    'Campus Leadership & Accreditation Briefing',
    'event',
    '2026-12-15 13:30:00',
    '2026-12-15 17:00:00',
    'Audio-Visual Room, Academic Building',
    'Academic Building',
    'Required for all recognized student organization officers.'
) AS seed
LEFT JOIN buildings ON buildings.name = seed.building_name
WHERE NOT EXISTS (
  SELECT 1
  FROM events
  WHERE events.title = seed.title
    AND events.starts_at = seed.starts_at
    AND events.source = 'local'
);

-- Repair links when this seed was run before its buildings existed.
UPDATE events AS event_row
JOIN (
  SELECT
    'General Student Orientation & Organization Fair' AS title,
    '2026-12-08 08:30:00' AS starts_at,
    'Gym' AS building_name
  UNION ALL SELECT
    'Scholarship Renewal & Document Verification',
    '2026-12-10 09:00:00',
    'Administration Building'
  UNION ALL SELECT
    'Campus Leadership & Accreditation Briefing',
    '2026-12-15 13:30:00',
    'Academic Building'
) AS seed
  ON seed.title = event_row.title
  AND seed.starts_at = event_row.starts_at
  AND event_row.source = 'local'
JOIN buildings AS building ON building.name = seed.building_name
SET event_row.building_id = building.id
WHERE event_row.building_id IS NULL OR event_row.building_id <> building.id;
