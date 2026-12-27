-- Let offices close on the half hour (16.5 = 4:30 PM), and correct the Cashier's closing time.
-- Fresh databases get this column type from database/schema.sql. Safe to rerun.
USE evsu_navigator;

ALTER TABLE offices MODIFY close_hour DECIMAL(4,2) NOT NULL DEFAULT 17;

UPDATE offices
SET close_hour = 16.5
WHERE slug = 'cashier' AND close_hour = 16 AND hours_label LIKE '%4:30 PM%';
