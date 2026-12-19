-- =====================================================================
-- 0004: the engine meter follows work done, not the number typed
--
-- Migration 0003 set the machine's meter to the larger of its own value and
-- a job card's end reading, and dropped a block from the planned hours once
-- any closed job card existed. A card with a start reading far below the
-- meter (start 0, end 3) then removed the booked hours without moving the
-- meter, so a machine could be given free hours.
--
-- Now a closed job card adds the hours it actually worked (end minus start)
-- to the meter, and a block's planned hours shrink only by the hours
-- already worked, never below zero. The planned and run hours always add
-- up to the booked block, whatever the start reading says, and cards synced
-- late or out of order give the same total. The start-reading trigger from
-- 0003 is no longer needed and is removed, because a wrong start reading
-- can no longer give anyone free hours.
-- =====================================================================
BEGIN;

DROP TRIGGER job_card_start_matches_machine ON job_card;
DROP FUNCTION check_job_card_start_reading();

CREATE OR REPLACE FUNCTION advance_engine_hours_from_job_card() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_worked numeric := NEW.hour_meter_end - NEW.hour_meter_start;
    v_before numeric := 0;
BEGIN
    -- A correction to an existing card adds only the difference.
    IF TG_OP = 'UPDATE' AND OLD.hour_meter_end IS NOT NULL AND OLD.machine_id = NEW.machine_id THEN
        v_before := OLD.hour_meter_end - OLD.hour_meter_start;
    END IF;
    UPDATE machine SET engine_hours = engine_hours + (v_worked - v_before) WHERE id = NEW.machine_id;
    RETURN NULL;
END $$;

DROP TRIGGER job_card_advances_engine_hours ON job_card;
CREATE TRIGGER job_card_advances_engine_hours
    AFTER INSERT OR UPDATE OF hour_meter_start, hour_meter_end, machine_id ON job_card
    FOR EACH ROW WHEN (NEW.hour_meter_end IS NOT NULL)
    EXECUTE FUNCTION advance_engine_hours_from_job_card();

-- Hours still to run: each block's work hours minus the hours already worked on
-- it by closed job cards of the same booking and machine, never below zero.
CREATE OR REPLACE FUNCTION machine_planned_engine_hours(p_machine_id integer, p_exclude_block_id bigint DEFAULT NULL)
RETURNS numeric
LANGUAGE sql STABLE AS $$
    SELECT coalesce(sum(greatest(
               schedule_work_hours(ms.starts_at, ms.ends_at, ms.travel_minutes) - worked.hours, 0)), 0)
    FROM machine_schedule ms
    JOIN booking b ON b.id = ms.booking_id
    CROSS JOIN LATERAL (
        SELECT coalesce(sum(jc.hour_meter_end - jc.hour_meter_start), 0) AS hours
        FROM job_card jc
        WHERE jc.booking_id = b.id AND jc.machine_id = ms.machine_id AND jc.hour_meter_end IS NOT NULL
    ) worked
    WHERE ms.machine_id = p_machine_id
      AND ms.kind = 'job'
      AND NOT ms.is_cancelled
      AND ms.id IS DISTINCT FROM p_exclude_block_id
      AND b.status <> 'cancelled'
$$;

COMMIT;
