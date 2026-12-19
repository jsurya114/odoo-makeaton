-- =====================================================================
-- 0004: the engine meter follows work done, not the number typed
--
-- Migration 0003 set the machine's meter to the larger of its own value and
-- a job card's end reading, and dropped a block from the planned hours once
-- any closed job card existed. A card with a start reading far below the
-- meter (start 0, end 3) then removed the booked hours without moving the
-- meter, so a machine could be given free hours.
--
-- Now every job card records the hours it has added to the meter
-- (counted_engine_hours), and the meter moves only by changes to that
-- number: a new card adds its hours, a correction adds the difference, a
-- change of machine moves the hours across, and a deleted card takes them
-- off. A booked block's hours shrink by the hours worked on that booking
-- and machine, counted once for the whole booking (never per block) and
-- never below zero. The start-reading trigger from 0003 is removed because
-- a wrong start reading can no longer give anyone free hours.
-- =====================================================================
BEGIN;

DROP TRIGGER job_card_start_matches_machine ON job_card;
DROP FUNCTION check_job_card_start_reading();
DROP TRIGGER job_card_advances_engine_hours ON job_card;
DROP FUNCTION advance_engine_hours_from_job_card();

ALTER TABLE job_card
    ADD COLUMN counted_engine_hours numeric(9,1) NOT NULL DEFAULT 0 CHECK (counted_engine_hours >= 0);
COMMENT ON COLUMN job_card.counted_engine_hours IS
    'Hours this card has added to machine.engine_hours. Set by trigger only; never edited by hand.';

-- Cards closed before this migration: the meter already includes their hours (0003 raised it to their end
-- reading), so record them as counted and later corrections move the meter by the difference.
UPDATE job_card SET counted_engine_hours = greatest(hour_meter_end - hour_meter_start, 0)
WHERE hour_meter_end IS NOT NULL;

CREATE FUNCTION advance_engine_hours_from_job_card() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_new numeric := greatest(coalesce(NEW.hour_meter_end - NEW.hour_meter_start, 0), 0);
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.machine_id = NEW.machine_id THEN
        UPDATE machine SET engine_hours = engine_hours + (v_new - OLD.counted_engine_hours)
        WHERE id = NEW.machine_id;
    ELSE
        IF TG_OP = 'UPDATE' THEN
            UPDATE machine SET engine_hours = engine_hours - OLD.counted_engine_hours WHERE id = OLD.machine_id;
        END IF;
        UPDATE machine SET engine_hours = engine_hours + v_new WHERE id = NEW.machine_id;
    END IF;
    -- Whatever was typed into the column, it always holds what this card has really added.
    NEW.counted_engine_hours := v_new;
    RETURN NEW;
END $$;

CREATE TRIGGER job_card_advances_engine_hours
    BEFORE INSERT OR UPDATE OF hour_meter_start, hour_meter_end, machine_id, counted_engine_hours ON job_card
    FOR EACH ROW EXECUTE FUNCTION advance_engine_hours_from_job_card();

CREATE FUNCTION remove_engine_hours_of_deleted_job_card() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE machine SET engine_hours = engine_hours - OLD.counted_engine_hours WHERE id = OLD.machine_id;
    RETURN OLD;
END $$;

CREATE TRIGGER job_card_removes_engine_hours
    AFTER DELETE ON job_card
    FOR EACH ROW EXECUTE FUNCTION remove_engine_hours_of_deleted_job_card();

-- Hours still to run: the work hours of every live block of a booking on a machine, added up, minus the hours
-- already worked on that booking and machine, never below zero. Worked hours are taken off once per booking
-- and machine, so a booking split into several blocks cannot hide more hours than were worked.
CREATE OR REPLACE FUNCTION machine_planned_engine_hours(p_machine_id integer, p_exclude_block_id bigint DEFAULT NULL)
RETURNS numeric
LANGUAGE sql STABLE AS $$
    SELECT coalesce(sum(greatest(g.block_hours - g.worked_hours, 0)), 0)
    FROM (
        SELECT sum(schedule_work_hours(ms.starts_at, ms.ends_at, ms.travel_minutes)) AS block_hours,
               (SELECT coalesce(sum(jc.counted_engine_hours), 0)
                FROM job_card jc
                WHERE jc.booking_id = ms.booking_id AND jc.machine_id = ms.machine_id) AS worked_hours
        FROM machine_schedule ms
        JOIN booking b ON b.id = ms.booking_id
        WHERE ms.machine_id = p_machine_id
          AND ms.kind = 'job'
          AND NOT ms.is_cancelled
          AND ms.id IS DISTINCT FROM p_exclude_block_id
          AND b.status <> 'cancelled'
        GROUP BY ms.booking_id, ms.machine_id
    ) g
$$;

COMMIT;
