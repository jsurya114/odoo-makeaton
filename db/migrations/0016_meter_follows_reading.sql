-- =====================================================================
-- Migration 0016: the machine's engine hours follow the meter the
-- operator reads.
--
-- Migration 0004 moved a machine's engine_hours only by the hours a job card
-- worked (end minus start). When the operator read 1250 at the start and 1253
-- at the end of a job and the record said 1200, the record became 1203 while
-- the meter on the machine said 1253: the two never matched, so Machines,
-- Service due and the hours left before a service were all off by the same
-- amount for ever.
--
-- Now the record is the highest end reading seen on the machine. Adding each
-- card's hours on top of a reading (the old rule) double counts when cards
-- arrive out of order, as offline phones do: record 1200, a later card
-- 1250 to 1253 syncs first (1253), then the earlier 1247 to 1250 would add 3
-- more (1256) although the meter says 1253. A maximum gives 1253 in any
-- order, when a card is sent again, and when it is corrected. The worked
-- hours (counted_engine_hours) still come from the card and still decide how
-- much of a booking's planned time is left. A reading below the record
-- changes nothing, and a lowered correction does not take the record down:
-- the office corrects the machine itself.
-- Because a typing slip such as 12500 for 1250 would push the record up for
-- good, a start reading may be at most 500 hours above the machine's record.
-- A card's hours also free that much of a booking's planned time, which is
-- safe only if the record has absorbed them; so a start reading more than 50
-- hours below the record is refused too (late offline cards are within a few
-- hours of it), and a 0 to 3 card cannot free hours the meter never counted.
-- =====================================================================

CREATE OR REPLACE FUNCTION advance_engine_hours_from_job_card() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_new numeric := greatest(coalesce(NEW.hour_meter_end - NEW.hour_meter_start, 0), 0);
    v_meter numeric;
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
    -- A start reading far above the machine's record is a typing slip; refuse it before it moves the meter.
    IF TG_OP = 'INSERT' OR OLD.hour_meter_start IS DISTINCT FROM NEW.hour_meter_start
       OR OLD.machine_id IS DISTINCT FROM NEW.machine_id THEN
        SELECT engine_hours INTO v_meter FROM machine WHERE id = NEW.machine_id;
        IF NEW.hour_meter_start < v_meter - 50 THEN
            RAISE EXCEPTION 'The start reading is more than 50 hours below the machine meter'
                USING ERRCODE = 'check_violation', CONSTRAINT = 'meter_start_matches_machine';
        END IF;
        IF NEW.hour_meter_start > v_meter + 500 THEN
            RAISE EXCEPTION 'The start reading is more than 500 hours above the machine meter'
                USING ERRCODE = 'check_violation', CONSTRAINT = 'meter_start_matches_machine';
        END IF;
    END IF;
    -- The record is the highest meter reading seen. A maximum gives the same answer whatever order cards arrive
    -- in (offline phones sync late), and when a card is sent again or corrected.
    IF NEW.hour_meter_end IS NOT NULL THEN
        UPDATE machine SET engine_hours = greatest(engine_hours, NEW.hour_meter_end) WHERE id = NEW.machine_id;
    END IF;
    -- Whatever was typed into the column, it always holds what this card has really added.
    NEW.counted_engine_hours := v_new;
    RETURN NEW;
END $$;
