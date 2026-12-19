-- =====================================================================
-- 0003: a machine cannot be booked past its service, and travel time is
-- part of every calendar block.
--
--   1. A machine_schedule block runs from departure to the end of work:
--      starts_at includes the drive, so the exclusion constraint already
--      stops two jobs overlapping on the road. travel_minutes must fit
--      inside the block.
--   2. Engine-hour budget: a job may not take an engine past its service
--      interval, counting hours already run AND hours already booked.
--      A trigger checks it under a row lock on the machine, so two staff
--      booking the same tractor at once cannot both squeeze in.
--   3. The engine's meter follows the job cards, and logging a scheduled
--      service resets the budget, so an overrun makes the machine due at
--      once and a service frees it again.
--   4. Per-acre services can carry engine hours per acre, so the booking
--      form can size the calendar block from the field's area.
--
-- Errors raised here use SQLSTATE 23514 (check_violation) with a
-- constraint name, like every other rule, so the API maps them the same way.
-- =====================================================================
BEGIN;

-- ---------- 1. Travel is part of the block ----------
COMMENT ON COLUMN machine_schedule.starts_at IS
    'When the machine is committed: departure for a job, so the drive is inside the block';
COMMENT ON COLUMN machine_schedule.travel_minutes IS
    'Drive time at the start of the block; the rest of the block is work';

ALTER TABLE machine_schedule
    ADD CONSTRAINT travel_fits_in_block
    CHECK (ends_at - starts_at > make_interval(mins => travel_minutes));

COMMENT ON COLUMN operator_schedule.starts_at IS
    'For a job, the same departure time as the machine block: the operator drives the machine';

-- ---------- 4. Engine hours per acre, to size per-acre blocks ----------
ALTER TABLE rental_service
    ADD COLUMN engine_hours_per_acre numeric(4,2) CHECK (engine_hours_per_acre > 0),
    ADD CONSTRAINT hours_per_acre_only_for_acre_billing
        CHECK (engine_hours_per_acre IS NULL OR billing_unit = 'acre');

-- ---------- 2. Engine-hour budget ----------

-- Work hours of one calendar block: its length minus the drive. Not rounded,
-- so a 5.04-hour job can never pass as 5.0.
CREATE FUNCTION schedule_work_hours(starts_at timestamptz, ends_at timestamptz, travel_minutes smallint)
RETURNS numeric
LANGUAGE sql IMMUTABLE AS $$
    SELECT extract(epoch FROM ends_at - starts_at) / 3600 - travel_minutes / 60.0
$$;

-- Engine hours a machine is already committed to but has not yet run:
-- live job blocks whose booking is open and whose job card has no end
-- reading for this machine. A block can be left out, so an edit to a
-- block is not counted twice.
CREATE FUNCTION machine_planned_engine_hours(p_machine_id integer, p_exclude_block_id bigint DEFAULT NULL)
RETURNS numeric
LANGUAGE sql STABLE AS $$
    SELECT coalesce(sum(schedule_work_hours(ms.starts_at, ms.ends_at, ms.travel_minutes)), 0)
    FROM machine_schedule ms
    JOIN booking b ON b.id = ms.booking_id
    WHERE ms.machine_id = p_machine_id
      AND ms.kind = 'job'
      AND NOT ms.is_cancelled
      AND ms.id IS DISTINCT FROM p_exclude_block_id
      AND b.status <> 'cancelled'
      AND NOT EXISTS (   -- this block's own hours are already on the meter
          SELECT 1 FROM job_card jc
          WHERE jc.booking_id = b.id
            AND jc.machine_id = ms.machine_id
            AND jc.hour_meter_end IS NOT NULL
            AND tstzrange(jc.started_at, coalesce(jc.ended_at, jc.started_at), '[]')
                && tstzrange(ms.starts_at, ms.ends_at, '[)'))
$$;

-- What the booking board shows: "TR-03: 5 h left before service".
CREATE VIEW machine_service_budget AS
SELECT m.id AS machine_id,
       m.code,
       mt.service_interval_hours,
       m.engine_hours - m.last_service_engine_hours AS hours_since_service,
       round(machine_planned_engine_hours(m.id), 2) AS planned_hours,
       round(mt.service_interval_hours
         - (m.engine_hours - m.last_service_engine_hours)
         - machine_planned_engine_hours(m.id), 2)   AS hours_left
FROM machine m
JOIN machine_type mt ON mt.id = m.machine_type_id
WHERE mt.has_engine AND m.status <> 'retired';

CREATE FUNCTION check_machine_service_budget() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_code      text;
    v_interval  integer;
    v_since     numeric;
    v_planned   numeric;
    v_needed    numeric;
    v_left      numeric;
BEGIN
    IF NEW.kind <> 'job' OR NEW.is_cancelled THEN
        RETURN NEW;
    END IF;

    -- Lock the machine row first. A second booking for the same machine
    -- waits here until the first commits, then sees its block below.
    SELECT m.code, mt.service_interval_hours, m.engine_hours - m.last_service_engine_hours
      INTO v_code, v_interval, v_since
    FROM machine m
    JOIN machine_type mt ON mt.id = m.machine_type_id
    WHERE m.id = NEW.machine_id
    FOR UPDATE OF m;

    IF v_interval IS NULL THEN   -- no engine: rotavator, seed drill, straw reaper
        RETURN NEW;
    END IF;

    v_planned := machine_planned_engine_hours(NEW.machine_id, NEW.id);
    v_needed  := schedule_work_hours(NEW.starts_at, NEW.ends_at, NEW.travel_minutes);
    v_left    := v_interval - v_since - v_planned;

    IF v_needed > v_left THEN
        RAISE EXCEPTION USING
            ERRCODE    = 'check_violation',
            CONSTRAINT = 'machine_within_service_hours',
            MESSAGE    = format('%s has %s h left before its service; this job needs %s h',
                                v_code, trim_scale(round(greatest(v_left, 0), 2)), trim_scale(round(v_needed, 2))),
            DETAIL     = format('Service every %s hours; %s run since the last service; %s already booked.',
                                v_interval, trim_scale(v_since), trim_scale(round(v_planned, 2))),
            HINT       = 'Choose another machine, a shorter job, or book after the service.';
    END IF;

    RETURN NEW;
END $$;

CREATE TRIGGER machine_within_service_hours
    BEFORE INSERT OR UPDATE ON machine_schedule   -- any column, booking_id included
    FOR EACH ROW EXECUTE FUNCTION check_machine_service_budget();

-- ---------- 3. The meter follows the work and the service ----------

-- An engine cannot run longer than the clock allows. A mistyped end reading
-- (1248 typed as 12450) would otherwise push the machine's meter far past its
-- service, and the meter never moves back. A reading needs an end time, and
-- the hours it adds may exceed the elapsed time by at most half an hour
-- (clock and meter are read by hand).
ALTER TABLE job_card
    ADD CONSTRAINT meter_within_elapsed_time CHECK (
        hour_meter_end IS NULL
        OR (ended_at IS NOT NULL
            AND hour_meter_end - hour_meter_start <= extract(epoch FROM ended_at - started_at) / 3600 + 0.5));

-- The start reading must also match the machine: the check above limits how
-- far one job can advance the meter, not where it starts. A start reading more
-- than an hour ahead of the machine's own meter is refused. (A start below the
-- meter is harmless, because the meter only ever takes the larger value.)
CREATE FUNCTION check_job_card_start_reading() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_meter numeric;
BEGIN
    SELECT engine_hours INTO v_meter FROM machine WHERE id = NEW.machine_id FOR UPDATE;
    IF NEW.hour_meter_start > v_meter + 1 THEN
        RAISE EXCEPTION USING
            ERRCODE = 'check_violation', CONSTRAINT = 'meter_start_matches_machine',
            MESSAGE = format('Start reading %s is ahead of the machine meter (%s). Check the reading.',
                             NEW.hour_meter_start, v_meter);
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER job_card_start_matches_machine
    BEFORE INSERT OR UPDATE OF hour_meter_start, machine_id ON job_card
    FOR EACH ROW EXECUTE FUNCTION check_job_card_start_reading();

-- A job card's end reading moves the engine's meter forward. An overrun
-- past the interval makes the machine due at once, and the budget above
-- then refuses its next job. The meter never moves back.
CREATE FUNCTION advance_engine_hours_from_job_card() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE machine
       SET engine_hours = greatest(engine_hours, NEW.hour_meter_end)
     WHERE id = NEW.machine_id;
    RETURN NULL;
END $$;

CREATE TRIGGER job_card_advances_engine_hours
    AFTER INSERT OR UPDATE OF hour_meter_end ON job_card
    FOR EACH ROW WHEN (NEW.hour_meter_end IS NOT NULL)
    EXECUTE FUNCTION advance_engine_hours_from_job_card();

-- A finished scheduled service resets the budget from the reading at service.
-- It is refused unless the service really happened: the reading cannot be
-- ahead of the machine's own meter or behind its last service, and the
-- calendar must hold a service block that overlaps the work. Otherwise a
-- wrong or invented entry could hand a machine a fresh budget.
CREATE FUNCTION check_scheduled_service() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_meter  numeric;
    v_last   numeric;
BEGIN
    SELECT engine_hours, last_service_engine_hours INTO v_meter, v_last
    FROM machine WHERE id = NEW.machine_id FOR UPDATE;

    IF NEW.engine_hours > v_meter OR NEW.engine_hours < v_last THEN
        RAISE EXCEPTION USING
            ERRCODE = 'check_violation', CONSTRAINT = 'service_reading_matches_meter',
            MESSAGE = format('Service reading %s must be between the last service (%s) and the meter (%s)',
                             NEW.engine_hours, v_last, v_meter);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM machine_schedule ms
        WHERE ms.machine_id = NEW.machine_id AND ms.kind = 'service' AND NOT ms.is_cancelled
          AND tstzrange(ms.starts_at, ms.ends_at, '[)')
              && tstzrange(NEW.reported_at, NEW.resolved_at, '[]')) THEN
        RAISE EXCEPTION USING
            ERRCODE = 'check_violation', CONSTRAINT = 'service_needs_calendar_block',
            MESSAGE = 'A scheduled service needs a service block on the machine calendar';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER scheduled_service_is_genuine
    BEFORE INSERT OR UPDATE ON maintenance_event
    FOR EACH ROW WHEN (NEW.kind = 'scheduled_service' AND NEW.resolved_at IS NOT NULL)
    EXECUTE FUNCTION check_scheduled_service();

CREATE FUNCTION reset_service_hours_from_maintenance() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE machine
       SET last_service_engine_hours = greatest(last_service_engine_hours, NEW.engine_hours)
     WHERE id = NEW.machine_id;
    RETURN NULL;
END $$;

CREATE TRIGGER scheduled_service_resets_budget
    AFTER INSERT OR UPDATE OF resolved_at ON maintenance_event
    FOR EACH ROW WHEN (NEW.kind = 'scheduled_service' AND NEW.resolved_at IS NOT NULL)
    EXECUTE FUNCTION reset_service_hours_from_maintenance();

-- ---------- Cancelling a booking frees its calendar ----------
-- Otherwise a cancelled booking keeps machine and operator slots blocked.
CREATE FUNCTION release_calendar_of_cancelled_booking() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE machine_schedule  SET is_cancelled = true WHERE booking_id = NEW.id AND NOT is_cancelled;
    UPDATE operator_schedule SET is_cancelled = true WHERE booking_id = NEW.id AND NOT is_cancelled;
    RETURN NULL;
END $$;

CREATE TRIGGER cancelled_booking_releases_calendar
    AFTER UPDATE OF status ON booking
    FOR EACH ROW WHEN (NEW.status = 'cancelled' AND OLD.status <> 'cancelled')
    EXECUTE FUNCTION release_calendar_of_cancelled_booking();

COMMIT;
