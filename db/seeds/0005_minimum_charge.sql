-- Minimum charge per service, so a tiny field still pays for the trip.
-- Needs migration 0005. Set to one hour or one acre at the standard rate.
-- ASSUMPTION: confirm with the owner and change here.
BEGIN;

UPDATE rental_service SET minimum_charge = 1000.00 WHERE code = 'tractor_rotavator';  -- ASSUMPTION
UPDATE rental_service SET minimum_charge =  900.00 WHERE code = 'seed_drill';         -- ASSUMPTION
UPDATE rental_service SET minimum_charge = 2000.00 WHERE code = 'combine_harvester';  -- ASSUMPTION
UPDATE rental_service SET minimum_charge = 1200.00 WHERE code = 'straw_reaper';       -- ASSUMPTION

COMMIT;
