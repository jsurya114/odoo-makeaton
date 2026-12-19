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
-- number: a new card adds its hours, a correction adds the difference, and
-- a change of machine moves the hours across. A confirmed card cannot be lowered
-- or moved, and a card that has added hours cannot be deleted. A booked block's hours shrink by the hours worked on that booking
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

-- Cards closed before this migration are frozen at 0 counted hours: the meter already holds whatever the old
-- rule gave them, and that cannot be recovered from the readings. A later correction to such a card can only
-- add hours (never take any off), so the mistake can only make a machine look more worked, never less.
-- (No environment has job cards yet: they start with the job-card module.)

CREATE FUNCTION advance_engine_hours_from_job_card() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_new numeric := greatest(coalesce(NEW.hour_meter_end - NEW.hour_meter_start, 0), 0);
BEGIN
    -- A card that has added hours stays with its booking: the planned hours of a booking depend on it.
    IF TG_OP = 'UPDATE' AND OLD.booking_id <> NEW.booking_id
       AND (OLD.counted_engine_hours > 0 OR OLD.farmer_confirmed_at IS NOT NULL) THEN
        RAISE EXCEPTION 'A job card that has added hours cannot be moved to another booking'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'job_card_booking_kept';
    END IF;
    -- A card the farmer has confirmed is history: its hours may not be lowered or moved to another machine.
    IF TG_OP = 'UPDATE' AND OLD.farmer_confirmed_at IS NOT NULL
       AND (v_new < OLD.counted_engine_hours OR OLD.machine_id <> NEW.machine_id) THEN
        RAISE EXCEPTION 'A job card the farmer has confirmed cannot have its hours lowered'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'job_card_confirmed_hours_kept';
    END IF;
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
    BEFORE INSERT OR UPDATE OF hour_meter_start, hour_meter_end, machine_id, booking_id, counted_engine_hours ON job_card
    FOR EACH ROW EXECUTE FUNCTION advance_engine_hours_from_job_card();

-- Job cards are operational history: they are cancelled or corrected, never deleted once they have added hours.
CREATE FUNCTION refuse_delete_of_counted_job_card() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.counted_engine_hours > 0 THEN
        RAISE EXCEPTION 'A job card that has added engine hours cannot be deleted'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'job_card_history_kept';
    END IF;
    RETURN OLD;
END $$;

CREATE TRIGGER job_card_history_kept
    BEFORE DELETE ON job_card
    FOR EACH ROW EXECUTE FUNCTION refuse_delete_of_counted_job_card();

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
