-- =====================================================================
-- Migration 0009: a service interval for each machine (machinery module).
--
-- Until now the hours between services came only from the machine type
-- (250 h for every tractor). Staff now add machines themselves, and an older
-- or heavier engine may need servicing sooner, so a machine can have its own
-- interval. Left empty it uses the machine type's, as before.
--
-- Everything that counted hours towards a service now reads the machine's own
-- interval first: the service due list (machine_service_due), the hours left
-- (machine_service_budget) and the booking rule that refuses a job past the
-- service (check_machine_service_budget). Their columns do not change.
-- =====================================================================

ALTER TABLE machine
    ADD COLUMN service_interval_hours integer CHECK (service_interval_hours > 0);

-- Only an engine is serviced by hours: a rotavator or seed drill has no interval to set.
CREATE FUNCTION check_machine_interval_needs_engine() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.service_interval_hours IS NOT NULL
       AND NOT (SELECT has_engine FROM machine_type WHERE id = NEW.machine_type_id) THEN
        RAISE EXCEPTION USING
            ERRCODE = 'check_violation', CONSTRAINT = 'machine_interval_needs_engine',
            MESSAGE = 'Only a machine with an engine has a service interval';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER machine_interval_needs_engine
    BEFORE INSERT OR UPDATE OF service_interval_hours, machine_type_id ON machine
    FOR EACH ROW EXECUTE FUNCTION check_machine_interval_needs_engine();

CREATE OR REPLACE VIEW machine_service_due AS
SELECT m.id AS machine_id,
       m.code,
       mt.code AS machine_type,
       m.engine_hours,
       m.last_service_engine_hours,
       coalesce(m.service_interval_hours, mt.service_interval_hours) AS service_interval_hours,
       m.engine_hours - m.last_service_engine_hours AS hours_since_service,
       (m.engine_hours - m.last_service_engine_hours)
         - coalesce(m.service_interval_hours, mt.service_interval_hours) AS hours_overdue,
       (m.engine_hours - m.last_service_engine_hours)
         >= coalesce(m.service_interval_hours, mt.service_interval_hours) AS is_due
FROM machine m
JOIN machine_type mt ON mt.id = m.machine_type_id
WHERE mt.has_engine AND m.status <> 'retired';

CREATE OR REPLACE VIEW machine_service_budget AS
SELECT m.id AS machine_id,
       m.code,
       coalesce(m.service_interval_hours, mt.service_interval_hours) AS service_interval_hours,
       m.engine_hours - m.last_service_engine_hours AS hours_since_service,
       round(machine_planned_engine_hours(m.id), 2) AS planned_hours,
       round(coalesce(m.service_interval_hours, mt.service_interval_hours)
         - (m.engine_hours - m.last_service_engine_hours)
         - machine_planned_engine_hours(m.id), 2)   AS hours_left
FROM machine m
JOIN machine_type mt ON mt.id = m.machine_type_id
WHERE mt.has_engine AND m.status <> 'retired';

CREATE OR REPLACE FUNCTION check_machine_service_budget() RETURNS trigger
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
    SELECT m.code, coalesce(m.service_interval_hours, mt.service_interval_hours),
           m.engine_hours - m.last_service_engine_hours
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
