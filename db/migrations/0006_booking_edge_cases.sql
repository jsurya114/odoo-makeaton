-- =====================================================================
-- 0006: edge cases from the field (issue #4)
--
--   1. Minimum charge: a tiny field still pays for the trip. Each service
--      has a minimum charge; a booking keeps the value it had when booked
--      (like quoted_rate), and the bill is never below it.
--   2. Booked by someone else: the sarpanch, a son or a neighbour may book
--      for a farmer. Their name (and phone, if given) is kept on the booking.
--   3. Disputed job card: a farmer who will not confirm records when and why.
--      The card stays unbilled until the office corrects it and the farmer
--      confirms; the dispute stays on the card as history.
--   4. Offline sync: a job card made on a phone carries the phone's own id,
--      so sending it twice saves it once.
--   5. A missing reason is refused, not only a blank one. The 0001 rules
--      wrote "x = 0 OR length(trim(reason)) > 0": with no reason at all that
--      is NULL, and a CHECK lets NULL through. So a booking could be cancelled,
--      or a UPI payment saved, with no reason or reference.
--
-- Already done elsewhere: the mechanic role was removed in 0002, and cash
-- handed over by operators is the field_cash table of the job-cards module.
-- Rules use SQLSTATE 23514 with a constraint name, like every other rule.
-- =====================================================================
BEGIN;

-- ---------- 1. Minimum charge ----------
ALTER TABLE rental_service
    ADD COLUMN minimum_charge numeric(10,2) NOT NULL DEFAULT 0 CHECK (minimum_charge >= 0);
COMMENT ON COLUMN rental_service.minimum_charge IS
    'Smallest bill for one job of this service, whatever the hours or acres. 0 means no minimum.';

ALTER TABLE booking
    ADD COLUMN minimum_charge numeric(10,2) NOT NULL DEFAULT 0 CHECK (minimum_charge >= 0);
COMMENT ON COLUMN booking.minimum_charge IS
    'The service''s minimum charge when booked. Set by trigger, so a later change to the service does not move old bills.';

-- The snapshot is taken by the database, never chosen by the caller.
CREATE FUNCTION copy_minimum_charge_to_booking() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.rental_service_id = OLD.rental_service_id THEN
        -- The booking owns a snapshot. A direct update must not change it after the booking is made.
        NEW.minimum_charge := OLD.minimum_charge;
    ELSE
        -- A deliberate service change takes that service's current minimum.
        SELECT minimum_charge INTO NEW.minimum_charge FROM rental_service WHERE id = NEW.rental_service_id;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER booking_takes_minimum_charge
    BEFORE INSERT OR UPDATE ON booking
    FOR EACH ROW EXECUTE FUNCTION copy_minimum_charge_to_booking();

-- The same columns as before, plus the minimum and the amount to bill.
CREATE OR REPLACE VIEW job_card_billable AS
SELECT jc.id AS job_card_id,
       b.id AS booking_id,
       b.farmer_id,
       rs.billing_unit,
       b.quoted_rate,
       (jc.hour_meter_end - jc.hour_meter_start) AS meter_hours,
       round(jc.downtime_minutes / 60.0, 2)      AS downtime_hours,
       q.billable_quantity,
       b.minimum_charge,
       greatest(b.minimum_charge - round(q.billable_quantity * b.quoted_rate, 2), 0) AS minimum_charge_adjustment,
       greatest(round(q.billable_quantity * b.quoted_rate, 2), b.minimum_charge) AS billable_amount
FROM job_card jc
JOIN booking b         ON b.id = jc.booking_id
JOIN rental_service rs ON rs.id = b.rental_service_id
CROSS JOIN LATERAL (
    SELECT CASE rs.billing_unit
               WHEN 'hour' THEN greatest(round((jc.hour_meter_end - jc.hour_meter_start) - jc.downtime_minutes / 60.0, 2), 0)
               WHEN 'acre' THEN jc.area_covered_acres
           END AS billable_quantity
) q
WHERE jc.farmer_confirmed_at IS NOT NULL;

-- ---------- 2. Booked by someone else ----------
ALTER TABLE booking
    ADD COLUMN booked_by_name  text,
    ADD COLUMN booked_by_phone text CHECK (booked_by_phone ~ '^[6-9][0-9]{9}$'),
    -- A phone alone says nothing: whoever booked must be named.
    ADD CONSTRAINT booked_by_is_named CHECK (
        (booked_by_name IS NULL AND booked_by_phone IS NULL)
        OR (booked_by_name IS NOT NULL AND length(trim(booked_by_name)) > 0)
    );
COMMENT ON COLUMN booking.booked_by_name IS
    'Who booked for the farmer (sarpanch, son, neighbour). Null when the farmer booked.';

-- ---------- 3. Disputed job card ----------
ALTER TABLE job_card ADD COLUMN farmer_disputed_at timestamptz;
COMMENT ON COLUMN job_card.farmer_disputed_at IS
    'When the farmer refused to confirm. Kept after the dispute is settled and the farmer confirms.';

-- Cards disputed before this column existed keep their note; date them at the job's end.
UPDATE job_card SET farmer_disputed_at = ended_at
WHERE farmer_dispute_note IS NOT NULL AND ended_at IS NOT NULL;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM job_card WHERE farmer_dispute_note IS NOT NULL AND ended_at IS NULL) THEN
        RAISE EXCEPTION 'Cannot migrate a dispute note without a finished job';
    END IF;
END $$;

ALTER TABLE job_card
    ADD CONSTRAINT dispute_is_explained CHECK (
        (farmer_disputed_at IS NULL AND farmer_dispute_note IS NULL)
        OR (farmer_disputed_at IS NOT NULL AND farmer_dispute_note IS NOT NULL
            AND length(trim(farmer_dispute_note)) > 0)
    ),
    ADD CONSTRAINT dispute_after_job_finished CHECK (
        farmer_disputed_at IS NULL OR (ended_at IS NOT NULL AND farmer_disputed_at >= ended_at)
    ),
    -- A confirmed card is settled; a dispute can only come before the confirmation.
    ADD CONSTRAINT confirm_after_dispute CHECK (
        farmer_disputed_at IS NULL OR farmer_confirmed_at IS NULL OR farmer_confirmed_at > farmer_disputed_at
    );

-- The office lists open disputes, oldest first.
CREATE INDEX job_card_open_dispute_idx ON job_card (farmer_disputed_at)
    WHERE farmer_disputed_at IS NOT NULL AND farmer_confirmed_at IS NULL;

-- ---------- 4. Offline sync ----------
ALTER TABLE job_card
    ADD COLUMN client_uuid uuid,
    ADD CONSTRAINT job_card_client_uuid_key UNIQUE (client_uuid);
COMMENT ON COLUMN job_card.client_uuid IS
    'Id the operator''s phone gave the card offline. Unique, so a second sync of the same card is refused. Null for cards made online.';

-- ---------- 5. A missing reason is refused ----------
-- Same rules and names as 0001; "reason IS NOT NULL AND" makes a missing reason false instead of NULL.
ALTER TABLE booking
    DROP CONSTRAINT override_is_explained,
    ADD CONSTRAINT override_is_explained CHECK (
        (queue_priority = 0 AND queue_override_reason IS NULL AND queue_override_by IS NULL)
        OR (queue_priority > 0 AND queue_override_reason IS NOT NULL AND length(trim(queue_override_reason)) > 0
            AND queue_override_by IS NOT NULL)
    ),
    DROP CONSTRAINT cancel_is_explained,
    ADD CONSTRAINT cancel_is_explained CHECK (
        status <> 'cancelled' OR (cancel_reason IS NOT NULL AND length(trim(cancel_reason)) > 0)
    );

ALTER TABLE job_card
    DROP CONSTRAINT downtime_is_explained,
    ADD CONSTRAINT downtime_is_explained CHECK (
        downtime_minutes = 0 OR (downtime_reason IS NOT NULL AND length(trim(downtime_reason)) > 0)
    );

ALTER TABLE tool_checkout
    DROP CONSTRAINT damage_is_explained,
    ADD CONSTRAINT damage_is_explained CHECK (
        damage_charge = 0 OR (damage_note IS NOT NULL AND length(trim(damage_note)) > 0)
    );

ALTER TABLE invoice
    DROP CONSTRAINT void_is_explained,
    ADD CONSTRAINT void_is_explained CHECK (
        NOT is_void OR (void_reason IS NOT NULL AND length(trim(void_reason)) > 0)
    );

ALTER TABLE payment
    DROP CONSTRAINT upi_has_reference,
    ADD CONSTRAINT upi_has_reference CHECK (
        method <> 'upi' OR (reference IS NOT NULL AND length(trim(reference)) > 0)
    );

COMMIT;
