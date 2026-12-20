-- =====================================================================
-- Migration 0017: an end reading is judged by the meter, not the clock.
--
-- Migration 0003 refused an end reading when the meter hours it added were
-- more than the clock time between start and end (plus half an hour). The
-- operator reads the machine's own meter, which is the truth; the times are
-- only as good as when they were tapped or typed. A job finished with the
-- end time set to the hours allocated, or logged later from the field, was
-- refused although the reading was right.
--
-- What the check was for is a typing slip (12450 for 1245), which would push
-- the machine's meter far past its service for good. That is still caught,
-- by a limit on how far one job can move the meter that does not depend on
-- the clock: 100 hours (about a fortnight of long days on one booking). An
-- end reading still needs an end time, and the start reading is still held
-- near the machine's record (migration 0016).
-- =====================================================================

ALTER TABLE job_card DROP CONSTRAINT meter_within_elapsed_time;

ALTER TABLE job_card
    ADD CONSTRAINT meter_job_span CHECK (
        hour_meter_end IS NULL
        OR (ended_at IS NOT NULL AND hour_meter_end - hour_meter_start <= 100));
