-- =====================================================================
-- Migration 0017: an end reading is judged by the work, with room, not by
-- the clock to the minute.
--
-- Migration 0003 refused an end reading when the meter hours it added were
-- more than the clock time between start and end plus half an hour. The
-- operator reads the machine's own meter, which is the truth; the times are
-- only as good as when they were tapped or typed. A job finished with the end
-- time set to the hours allocated, or logged later from the field, was
-- refused although the reading was right.
--
-- What the check was for is a typing slip (12450 for 1245, or 1299 for 1209),
-- which would push the machine's record up for good and inflate the bill. So
-- the limit stays tied to the work, but to the larger of the clock time and
-- the hours booked for this machine, with a margin of half as much again and
-- one hour: a 3-hour job may read up to 5.5 meter hours, a 2-hour job 4. A
-- slip of a digit is far outside that. An end reading still needs an end
-- time. A reading beyond the limit is refused with a message; the office
-- corrects the card.
-- =====================================================================

ALTER TABLE job_card DROP CONSTRAINT meter_within_elapsed_time;

CREATE FUNCTION check_job_card_meter_span() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_clock   numeric;
    v_planned numeric;
    v_allowed numeric;
BEGIN
    IF NEW.hour_meter_end IS NULL THEN
        RETURN NEW;
    END IF;
    IF NEW.ended_at IS NULL THEN
        RAISE EXCEPTION 'An end reading needs an end time'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'meter_within_elapsed_time';
    END IF;
    v_clock := extract(epoch FROM NEW.ended_at - NEW.started_at) / 3600;
    SELECT coalesce(max(schedule_work_hours(starts_at, ends_at, travel_minutes)), 0) INTO v_planned
    FROM machine_schedule
    WHERE booking_id = NEW.booking_id AND machine_id = NEW.machine_id AND NOT is_cancelled;
    v_allowed := greatest(v_clock, v_planned) * 1.5 + 1;
    IF NEW.hour_meter_end - NEW.hour_meter_start > v_allowed THEN
        RAISE EXCEPTION 'The end reading adds % meter hours; at most % are believable for this job',
                        trim_scale(round(NEW.hour_meter_end - NEW.hour_meter_start, 2)),
                        trim_scale(round(v_allowed, 2))
            USING ERRCODE = 'check_violation', CONSTRAINT = 'meter_within_elapsed_time',
                  HINT = 'Check the reading. If it is right, ask the office to correct the job card.';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER job_card_meter_span
    BEFORE INSERT OR UPDATE OF hour_meter_start, hour_meter_end, started_at, ended_at, machine_id ON job_card
    FOR EACH ROW EXECUTE FUNCTION check_job_card_meter_span();

-- A card's hours also free that much of a booking's planned time, which is
-- safe only if the machine's record has absorbed them. So a start reading far
-- below the record is refused too: late offline cards are within a few hours
-- of it, while a 0 to 3 card would free hours the meter never counted.
CREATE FUNCTION check_job_card_start_not_far_below() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_meter numeric;
BEGIN
    SELECT engine_hours INTO v_meter FROM machine WHERE id = NEW.machine_id;
    IF NEW.hour_meter_start < v_meter - 50 THEN
        RAISE EXCEPTION 'The start reading is more than 50 hours below the machine meter'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'meter_start_matches_machine';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER job_card_start_not_far_below
    BEFORE INSERT OR UPDATE OF hour_meter_start, machine_id ON job_card
    FOR EACH ROW EXECUTE FUNCTION check_job_card_start_not_far_below();
