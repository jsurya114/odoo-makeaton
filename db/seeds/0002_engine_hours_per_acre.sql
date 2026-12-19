-- Engine hours per acre for the per-acre services, used to size the
-- calendar block from the field's area. Needs migration 0002.
-- ASSUMPTION: rough field rates; confirm with the owner and change here.
BEGIN;

UPDATE rental_service SET engine_hours_per_acre = 1.00 WHERE code = 'seed_drill';         -- ASSUMPTION
UPDATE rental_service SET engine_hours_per_acre = 0.50 WHERE code = 'combine_harvester';  -- ASSUMPTION
UPDATE rental_service SET engine_hours_per_acre = 1.00 WHERE code = 'straw_reaper';       -- ASSUMPTION

COMMIT;
