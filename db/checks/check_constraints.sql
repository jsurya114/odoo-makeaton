-- =====================================================================
-- Proves the database refuses what the brief says must never happen.
-- Runs inside one transaction and rolls everything back.
-- Use it to test, and show it in the demo:
--   psql -d agri_rental -f check_constraints.sql
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE check_result (test text, passed boolean, detail text);

CREATE FUNCTION pg_temp.expect_error(test text, stmt text, expected_sqlstate text) RETURNS void AS $$
BEGIN
    EXECUTE stmt;
    INSERT INTO check_result VALUES (test, false, 'was allowed');
EXCEPTION WHEN OTHERS THEN
    INSERT INTO check_result VALUES (test, SQLSTATE = expected_sqlstate, SQLSTATE || ': ' || SQLERRM);
END $$ LANGUAGE plpgsql;

CREATE FUNCTION pg_temp.expect_ok(test text, stmt text) RETURNS void AS $$
BEGIN
    EXECUTE stmt;
    INSERT INTO check_result VALUES (test, true, 'allowed');
EXCEPTION WHEN OTHERS THEN
    INSERT INTO check_result VALUES (test, false, SQLSTATE || ': ' || SQLERRM);
END $$ LANGUAGE plpgsql;

-- ---------- Test data (rolled back at the end) ----------
INSERT INTO app_user (full_name, phone, role, password_hash, hourly_wage) VALUES
    ('Staff Test',    '9000000001', 'staff',    'test-hash', NULL),
    ('Operator Test', '9000000002', 'operator', 'test-hash', 150),
    ('Other Staff',   '9000000003', 'staff',    'test-hash', NULL);

INSERT INTO village (district_id, name, latitude, longitude)
SELECT id, 'Test Village', 22.7196, 75.8577 FROM district WHERE name = 'Indore';

INSERT INTO farmer (full_name, phone, village_id)
SELECT x.full_name, x.phone, v.id
FROM (VALUES ('Ramesh Patel', '9000000010'), ('Suresh Yadav', '9000000011')) AS x(full_name, phone)
CROSS JOIN village v WHERE v.name = 'Test Village';

INSERT INTO field (farmer_id, village_id, label, area_acres, entered_area, entered_unit)
SELECT f.id, f.village_id, x.label, x.acres, x.entered, 'bigha'
FROM (VALUES ('9000000010', 'Near the canal', 3.00, 12), ('9000000011', 'Behind the temple', 2.00, 8)) AS x(phone, label, acres, entered)
JOIN farmer f ON f.phone = x.phone;

INSERT INTO booking (farmer_id, field_id, rental_service_id, season_id, crop, preferred_date, queued_at, quoted_rate, estimated_quantity, created_by)
SELECT f.id, fl.id, rs.id, s.id, 'soybean', DATE '2026-06-20', TIMESTAMPTZ '2026-06-18 07:00+05:30', 1000, 3,
       (SELECT id FROM app_user WHERE phone = '9000000001')
FROM farmer f
JOIN field fl ON fl.farmer_id = f.id
JOIN rental_service rs ON rs.code = 'tractor_rotavator'
JOIN season s ON s.name = 'Kharif 2026';

-- ---------- Scene 2: one machine, one farmer at a time ----------
SELECT pg_temp.expect_ok('TR-01 booked 06:00-09:00 for Ramesh', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', b.id, '2026-06-20 06:00+05:30', '2026-06-20 09:00+05:30'
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-01' AND f.phone = '9000000010' $q$);

SELECT pg_temp.expect_error('TR-01 cannot also go to Suresh at 08:00', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', b.id, '2026-06-20 08:00+05:30', '2026-06-20 10:00+05:30'
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-01' AND f.phone = '9000000011' $q$, '23P01');

SELECT pg_temp.expect_ok('TR-01 can go to Suresh right after, at 09:00', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at, travel_minutes)
    SELECT m.id, 'job', b.id, '2026-06-20 09:00+05:30', '2026-06-20 11:30+05:30', 30
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-01' AND f.phone = '9000000011' $q$);

SELECT pg_temp.expect_error('A broken machine cannot be booked', $q$
    WITH breakdown AS (
        INSERT INTO machine_schedule (machine_id, kind, starts_at, ends_at, note)
        SELECT id, 'breakdown', '2026-06-21 06:00+05:30', '2026-06-21 18:00+05:30', 'Snapped belt'
        FROM machine WHERE code = 'TR-02' RETURNING machine_id)
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', (SELECT min(id) FROM booking), '2026-06-21 10:00+05:30', '2026-06-21 12:00+05:30'
    FROM machine m WHERE m.code = 'TR-02' $q$, '23P01');

SELECT pg_temp.expect_error('Operator on leave (sowing at home) cannot be booked', $q$
    WITH leave AS (
        INSERT INTO operator_schedule (operator_id, kind, starts_at, ends_at, note)
        SELECT id, 'leave', '2026-06-22 00:00+05:30', '2026-06-25 00:00+05:30', 'Sowing own field'
        FROM app_user WHERE phone = '9000000002' RETURNING operator_id)
    INSERT INTO operator_schedule (operator_id, kind, booking_id, starts_at, ends_at)
    SELECT id, 'job', (SELECT min(id) FROM booking), '2026-06-23 06:00+05:30', '2026-06-23 09:00+05:30'
    FROM app_user WHERE phone = '9000000002' $q$, '23P01');

SELECT pg_temp.expect_error('Only an operator can be put on the operator calendar', $q$
    INSERT INTO operator_schedule (operator_id, kind, starts_at, ends_at)
    SELECT id, 'leave', '2026-07-01 00:00+05:30', '2026-07-02 00:00+05:30'
    FROM app_user WHERE phone = '9000000003' $q$, '23503');

-- ---------- Scene 1: data integrity ----------
SELECT pg_temp.expect_error('A booking cannot use another farmer''s field', $q$
    INSERT INTO booking (farmer_id, field_id, rental_service_id, season_id, preferred_date, queued_at, quoted_rate, estimated_quantity, created_by)
    SELECT f1.id, fl2.id, 1, 1, DATE '2026-06-20', now(), 900, 2, (SELECT id FROM app_user WHERE phone = '9000000001')
    FROM farmer f1, field fl2 JOIN farmer f2 ON f2.id = fl2.farmer_id
    WHERE f1.phone = '9000000010' AND f2.phone = '9000000011' $q$, '23503');

SELECT pg_temp.expect_error('A phone number must be a valid Indian mobile', $q$
    INSERT INTO farmer (full_name, phone, village_id) SELECT 'Bad Phone', '12345', id FROM village LIMIT 1 $q$, '23514');

-- ---------- Scene 2: fair queue and rates ----------
SELECT pg_temp.expect_error('Jumping the queue needs a written reason', $q$
    UPDATE booking SET queue_priority = 5 WHERE id = (SELECT min(id) FROM booking) $q$, '23514');

SELECT pg_temp.expect_ok('Jumping the queue with a reason and a name is allowed', $q$
    UPDATE booking SET queue_priority = 5, queue_override_reason = 'Crop ready, heavy rain forecast',
        queue_override_by = (SELECT id FROM app_user WHERE phone = '9000000001')
    WHERE id = (SELECT min(id) FROM booking) $q$);

SELECT pg_temp.expect_error('Two standard rates for one service cannot overlap', $q$
    INSERT INTO rate_card (rental_service_id, rate, valid_from)
    SELECT id, 1100, DATE '2026-12-01' FROM rental_service WHERE code = 'tractor_rotavator' $q$, '23P01');

-- ---------- Scene 3: job card evidence ----------
SELECT pg_temp.expect_error('Farmer cannot confirm a job without the field photo', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end, farmer_confirmed_at)
    SELECT (SELECT min(id) FROM booking), m.id, u.id, '2026-06-20 06:00+05:30', '2026-06-20 10:30+05:30', 1200, 1204.5, now()
    FROM machine m, app_user u WHERE m.code = 'TR-01' AND u.phone = '9000000002' $q$, '23514');

SELECT pg_temp.expect_error('Stuck time cannot exceed the meter reading', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end, downtime_minutes, downtime_reason)
    SELECT (SELECT min(id) FROM booking), m.id, u.id, '2026-06-20 06:00+05:30', '2026-06-20 07:10+05:30', 1200, 1201, 90, 'Stuck in black soil'
    FROM machine m, app_user u WHERE m.code = 'TR-01' AND u.phone = '9000000002' $q$, '23514');

SELECT pg_temp.expect_ok('Complete job card: 4.5 meter hours, 1 hour stuck in mud', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end,
                          downtime_minutes, downtime_reason, area_covered_acres, finished_field_photo_path, farmer_confirmed_at)
    SELECT (SELECT min(id) FROM booking), m.id, u.id, '2026-06-20 06:00+05:30', '2026-06-20 10:30+05:30', 1200, 1204.5,
           60, 'Stuck in wet black soil', 3, 'uploads/job-1.jpg', '2026-06-20 10:35+05:30'
    FROM machine m, app_user u WHERE m.code = 'TR-01' AND u.phone = '9000000002' $q$);

-- ---------- Scene 4: tools ----------
SELECT pg_temp.expect_ok('SPR-01 goes out to Ramesh', $q$
    INSERT INTO tool_checkout (tool_id, farmer_id, checked_out_at, due_back_at, daily_rate, deposit_amount, condition_out,
                               checked_out_by, deposit_method)
    SELECT t.id, f.id, '2026-08-10 08:00+05:30', '2026-08-12 08:00+05:30', 300, 1000, 'good', u.id, 'cash'
    FROM tool t, farmer f, app_user u WHERE t.code = 'SPR-01' AND f.phone = '9000000010' AND u.phone = '9000000001' $q$);

SELECT pg_temp.expect_error('SPR-01 cannot go out again before it is back', $q$
    INSERT INTO tool_checkout (tool_id, farmer_id, due_back_at, daily_rate, deposit_amount, condition_out, checked_out_by,
                               deposit_method)
    SELECT t.id, f.id, now() + interval '1 day', 300, 1000, 'good', u.id, 'cash'
    FROM tool t, farmer f, app_user u WHERE t.code = 'SPR-01' AND f.phone = '9000000011' AND u.phone = '9000000001' $q$, '23505');

-- Migration 0014: the deposit is paid, the refund handed back, and the tool checked item by item.
SELECT pg_temp.expect_error('A tool cannot go out without saying how its deposit was paid', $q$
    INSERT INTO tool_checkout (tool_id, farmer_id, due_back_at, daily_rate, deposit_amount, condition_out, checked_out_by)
    SELECT t.id, f.id, now() + interval '1 day', 300, 1000, 'good', u.id
    FROM tool t, farmer f, app_user u WHERE t.code = 'SPR-02' AND f.phone = '9000000011' AND u.phone = '9000000001' $q$, '23514');

SELECT pg_temp.expect_error('A deposit paid by UPI needs its reference', $q$
    INSERT INTO tool_checkout (tool_id, farmer_id, due_back_at, daily_rate, deposit_amount, condition_out, checked_out_by,
                               deposit_method, deposit_reference)
    SELECT t.id, f.id, now() + interval '1 day', 300, 1000, 'good', u.id, 'upi', ' '
    FROM tool t, farmer f, app_user u WHERE t.code = 'SPR-02' AND f.phone = '9000000011' AND u.phone = '9000000001' $q$, '23514');

SELECT pg_temp.expect_ok('SPR-01 leaves with every item checked', $q$
    INSERT INTO tool_inspection (tool_checkout_id, stage, item, is_ok)
    SELECT tc.id, 'out', item, true
    FROM tool_checkout tc CROSS JOIN unnest(enum_range(NULL::tool_check_item)) AS item
    WHERE tc.tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$);

SELECT pg_temp.expect_error('An item cannot be checked twice at the same stage', $q$
    INSERT INTO tool_inspection (tool_checkout_id, stage, item, is_ok)
    SELECT tc.id, 'out', 'body', true FROM tool_checkout tc
    WHERE tc.tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$, '23505');

SELECT pg_temp.expect_error('A failed item needs a note', $q$
    INSERT INTO tool_inspection (tool_checkout_id, stage, item, is_ok, note)
    SELECT tc.id, 'in', 'tank_hose', false, '  ' FROM tool_checkout tc
    WHERE tc.tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$, '23514');

SELECT pg_temp.expect_ok('The cracked tank is noted when SPR-01 comes back', $q$
    INSERT INTO tool_inspection (tool_checkout_id, stage, item, is_ok, note)
    SELECT tc.id, 'in', 'tank_hose', false, 'Cracked tank' FROM tool_checkout tc
    WHERE tc.tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$);

SELECT pg_temp.expect_ok('SPR-01 back 3 days late with a cracked tank', $q$
    UPDATE tool_checkout SET returned_at = '2026-08-15 08:00+05:30', condition_in = 'damaged',
        damage_note = 'Cracked tank', damage_charge = 400, deposit_refunded = 0,
        checked_in_by = (SELECT id FROM app_user WHERE phone = '9000000001')
    WHERE tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$);

SELECT pg_temp.expect_error('A refund owed must say how it was handed back', $q$
    UPDATE tool_checkout SET deposit_refunded = 100
    WHERE tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$, '23514');

SELECT pg_temp.expect_error('No refund method when nothing was refunded', $q$
    UPDATE tool_checkout SET refund_method = 'cash'
    WHERE tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$, '23514');

SELECT pg_temp.expect_error('A refund by UPI needs its reference', $q$
    UPDATE tool_checkout SET deposit_refunded = 100, refund_method = 'upi'
    WHERE tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$, '23514');

-- ---------- Scene 5: service hours and travel (migration 0003) ----------
-- TR-03 has run 245 of its 250 hours since the last service: 5 hours left.
UPDATE machine SET engine_hours = 1245, last_service_engine_hours = 1000 WHERE code = 'TR-03';

SELECT pg_temp.expect_ok('TR-03 with 5 hours left takes a 4-hour job', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', b.id, '2026-06-24 06:00+05:30', '2026-06-24 10:00+05:30'
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-03' AND f.phone = '9000000010' $q$);

SELECT pg_temp.expect_error('TR-03 then refuses a 3-hour job: 1 hour left, counting the booked job', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', b.id, '2026-06-24 11:00+05:30', '2026-06-24 14:00+05:30'
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-03' AND f.phone = '9000000011' $q$, '23514');

SELECT pg_temp.expect_ok('TR-03 takes a 1-hour job that fits exactly; the 30-minute drive is not engine work', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at, travel_minutes)
    SELECT m.id, 'job', b.id, '2026-06-24 14:00+05:30', '2026-06-24 15:30+05:30', 30
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-03' AND f.phone = '9000000011' $q$);

SELECT pg_temp.expect_error('TR-03 at 0 hours left refuses even a 30-minute job', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', b.id, '2026-06-25 06:00+05:30', '2026-06-25 06:30+05:30'
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-03' AND f.phone = '9000000010' $q$, '23514');

SELECT pg_temp.expect_ok('A service block can still go on TR-03', $q$
    INSERT INTO machine_schedule (machine_id, kind, starts_at, ends_at, note)
    SELECT id, 'service', '2026-06-25 08:00+05:30', '2026-06-25 12:00+05:30', '250-hour service'
    FROM machine WHERE code = 'TR-03' $q$);

SELECT pg_temp.expect_error('A service entry with no service block on the calendar is refused', $q$
    INSERT INTO maintenance_event (machine_id, kind, reported_at, reported_by, engine_hours, description, resolved_at)
    SELECT m.id, 'scheduled_service', '2026-07-10 08:00+05:30', u.id, 1245, 'Invented service', '2026-07-10 12:00+05:30'
    FROM machine m, app_user u WHERE m.code = 'TR-03' AND u.phone = '9000000003' $q$, '23514');

SELECT pg_temp.expect_error('A service reading ahead of the meter is refused', $q$
    INSERT INTO maintenance_event (machine_id, kind, reported_at, reported_by, engine_hours, description, resolved_at)
    SELECT m.id, 'scheduled_service', '2026-06-25 08:00+05:30', u.id, 1500, 'Reading too high', '2026-06-25 12:00+05:30'
    FROM machine m, app_user u WHERE m.code = 'TR-03' AND u.phone = '9000000003' $q$, '23514');

SELECT pg_temp.expect_ok('Logging the service resets TR-03''s budget', $q$
    INSERT INTO maintenance_event (machine_id, kind, reported_at, reported_by, engine_hours, description, mechanic_contact, resolved_at)
    SELECT m.id, 'scheduled_service', '2026-06-25 08:00+05:30', u.id, 1245, '250-hour service', 'Workshop mechanic', '2026-06-25 12:00+05:30'
    FROM machine m, app_user u WHERE m.code = 'TR-03' AND u.phone = '9000000003' $q$);

SELECT pg_temp.expect_ok('After its service TR-03 takes the 3-hour job', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', b.id, '2026-06-26 06:00+05:30', '2026-06-26 09:00+05:30'
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-03' AND f.phone = '9000000011' $q$);

SELECT pg_temp.expect_error('An overdue harvester cannot take a job', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', (SELECT min(id) FROM booking), '2026-10-20 07:00+05:30', '2026-10-20 09:00+05:30'
    FROM machine m WHERE m.code = 'CH-01' $q$, '23514');

-- TR-05 has 2 hours left; Suresh's second job overruns to 3 meter hours.
UPDATE machine SET engine_hours = 1248, last_service_engine_hours = 1000 WHERE code = 'TR-05';
INSERT INTO booking (farmer_id, field_id, rental_service_id, season_id, crop, preferred_date, queued_at, quoted_rate, estimated_quantity, created_by)
SELECT f.id, fl.id, rs.id, s.id, 'soybean', DATE '2026-06-27', TIMESTAMPTZ '2026-06-26 07:00+05:30', 1000, 2,
       (SELECT id FROM app_user WHERE phone = '9000000001')
FROM farmer f JOIN field fl ON fl.farmer_id = f.id
JOIN rental_service rs ON rs.code = 'tractor_rotavator'
JOIN season s ON s.name = 'Kharif 2026'
WHERE f.phone = '9000000011';

SELECT pg_temp.expect_ok('A job card ending past the service moves TR-05''s meter to 1251', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end)
    SELECT b.id, m.id, u.id, '2026-06-27 06:00+05:30', '2026-06-27 09:00+05:30', 1248, 1251
    FROM booking b, machine m, app_user u
    WHERE b.queued_at = '2026-06-26 07:00+05:30' AND m.code = 'TR-05' AND u.phone = '9000000002' $q$);

SELECT pg_temp.expect_error('A mistyped end reading (12450 for a 3-hour job) is refused', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end)
    SELECT b.id, m.id, u.id, '2026-06-28 06:00+05:30', '2026-06-28 09:00+05:30', 1251, 12450
    FROM booking b, machine m, app_user u
    WHERE b.queued_at = '2026-06-18 07:00+05:30' AND m.code = 'TR-05' AND u.phone = '9000000002' LIMIT 1 $q$, '23514');

SELECT pg_temp.expect_ok('A card read from the machine meter (3 hours) moves the record up by those 3 hours', $q$
    DO $do$
    DECLARE before numeric; after numeric;
    BEGIN
        SELECT engine_hours INTO before FROM machine WHERE code = 'TR-05';
        INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end)
        SELECT b.id, m.id, u.id, '2026-06-28 06:00+05:30', '2026-06-28 09:00+05:30', m.engine_hours, m.engine_hours + 3
        FROM booking b, machine m, app_user u
        WHERE b.queued_at = '2026-06-18 07:00+05:30' AND m.code = 'TR-05' AND u.phone = '9000000002' LIMIT 1;
        SELECT engine_hours INTO after FROM machine WHERE code = 'TR-05';
        IF after <> before + 3 THEN RAISE EXCEPTION 'meter moved by %, expected 3', after - before; END IF;
    END $do$ $q$);

SELECT pg_temp.expect_error('A start reading far below the record is refused: it would free planned hours the record never absorbed', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end)
    SELECT b.id, m.id, u.id, '2026-06-27 06:00+05:30', '2026-06-27 09:00+05:30', 0, 3
    FROM booking b, machine m, app_user u
    WHERE b.queued_at = '2026-06-26 07:00+05:30' AND m.code = 'TR-05' AND u.phone = '9000000002' LIMIT 1 $q$, '23514');

SELECT pg_temp.expect_ok('Correcting that card down does not lower the machine record', $q$
    DO $do$
    DECLARE before numeric; after numeric;
    BEGIN
        SELECT engine_hours INTO before FROM machine WHERE code = 'TR-05';
        UPDATE job_card SET hour_meter_end = hour_meter_start + 2, ended_at = '2026-06-28 08:00+05:30'
        WHERE machine_id = (SELECT id FROM machine WHERE code = 'TR-05') AND started_at = '2026-06-28 06:00+05:30';
        SELECT engine_hours INTO after FROM machine WHERE code = 'TR-05';
        IF after <> before THEN RAISE EXCEPTION 'meter moved by %, expected 0', after - before; END IF;
    END $do$ $q$);

SELECT pg_temp.expect_error('A card that has added hours cannot be moved to another booking', $q$
    UPDATE job_card SET booking_id = (SELECT max(id) FROM booking)
    WHERE machine_id = (SELECT id FROM machine WHERE code = 'TR-05') AND started_at = '2026-06-28 06:00+05:30'
      AND booking_id <> (SELECT max(id) FROM booking) $q$, '23514');

SELECT pg_temp.expect_error('A card that has added hours cannot be deleted', $q$
    DELETE FROM job_card
    WHERE machine_id = (SELECT id FROM machine WHERE code = 'TR-05') AND started_at = '2026-06-28 06:00+05:30' $q$, '23514');

SELECT pg_temp.expect_error('A card the farmer has confirmed cannot be lowered', $q$
    DO $do$
    BEGIN
        UPDATE job_card SET farmer_confirmed_at = now(), finished_field_photo_path = 'photo.jpg'
        WHERE machine_id = (SELECT id FROM machine WHERE code = 'TR-05') AND started_at = '2026-06-28 06:00+05:30';
        UPDATE job_card SET hour_meter_end = hour_meter_start + 1, ended_at = '2026-06-28 07:00+05:30'
        WHERE machine_id = (SELECT id FROM machine WHERE code = 'TR-05') AND started_at = '2026-06-28 06:00+05:30';
    END $do$ $q$, '23514');

SELECT pg_temp.expect_ok('Hours worked are taken off once per booking, not once per block', $q$
    DO $do$
    DECLARE v_booking bigint; planned numeric;
    BEGIN
        INSERT INTO booking (farmer_id, field_id, rental_service_id, season_id, preferred_date, queued_at,
                             quoted_rate, estimated_quantity, created_by)
        SELECT farmer_id, field_id, rental_service_id, season_id, '2026-07-01', '2026-06-30 08:00+05:30',
               quoted_rate, 6, created_by
        FROM booking ORDER BY id LIMIT 1
        RETURNING id INTO v_booking;
        INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
        SELECT m.id, 'job', v_booking, d.s, d.s + interval '3 hours'
        FROM machine m,
             (VALUES ('2026-07-01 06:00+05:30'::timestamptz), ('2026-07-01 10:00+05:30'::timestamptz)) d(s)
        WHERE m.code = 'TR-06';
        INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end)
        SELECT v_booking, m.id, u.id, '2026-07-01 06:00+05:30', '2026-07-01 09:00+05:30', m.engine_hours, m.engine_hours + 3
        FROM machine m, app_user u WHERE m.code = 'TR-06' AND u.phone = '9000000002';
        planned := machine_planned_engine_hours((SELECT id FROM machine WHERE code = 'TR-06'));
        IF planned <> 3 THEN RAISE EXCEPTION 'planned % hours, expected 3 (6 booked minus 3 worked)', planned; END IF;
    END $do$ $q$);

SELECT pg_temp.expect_error('An end reading with no end time is refused', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, hour_meter_start, hour_meter_end)
    SELECT b.id, m.id, u.id, '2026-06-28 06:00+05:30', 1251, 1252
    FROM booking b, machine m, app_user u
    WHERE b.queued_at = '2026-06-18 07:00+05:30' AND m.code = 'TR-05' AND u.phone = '9000000002' LIMIT 1 $q$, '23514');

SELECT pg_temp.expect_error('After the overrun TR-05 refuses its next job until serviced', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', (SELECT min(id) FROM booking), '2026-06-28 06:00+05:30', '2026-06-28 07:00+05:30'
    FROM machine m WHERE m.code = 'TR-05' $q$, '23514');

SELECT pg_temp.expect_ok('Cancelling a booking frees its machine slot', $q$
    UPDATE booking SET status = 'cancelled', cancel_reason = 'Rain'
    WHERE id = (SELECT booking_id FROM machine_schedule ms JOIN machine m ON m.id = ms.machine_id
                WHERE m.code = 'TR-03' AND ms.starts_at = '2026-06-26 06:00+05:30') $q$);

SELECT pg_temp.expect_ok('The freed TR-03 slot can be booked again', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', b.id, '2026-06-26 06:00+05:30', '2026-06-26 09:00+05:30'
    FROM machine m, booking b JOIN farmer f ON f.id = b.farmer_id
    WHERE m.code = 'TR-03' AND f.phone = '9000000010' AND b.status <> 'cancelled' LIMIT 1 $q$);

SELECT pg_temp.expect_ok('TR-04 booked 06:00-09:00 in the first village', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at)
    SELECT m.id, 'job', (SELECT min(id) FROM booking), '2026-06-29 06:00+05:30', '2026-06-29 09:00+05:30'
    FROM machine m WHERE m.code = 'TR-04' $q$);

SELECT pg_temp.expect_error('TR-04 cannot start a 09:00 job 30 minutes away: the drive overlaps', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at, travel_minutes)
    SELECT m.id, 'job', (SELECT max(id) FROM booking), '2026-06-29 08:30+05:30', '2026-06-29 11:00+05:30', 30
    FROM machine m WHERE m.code = 'TR-04' $q$, '23P01');

SELECT pg_temp.expect_error('Travel must fit inside its block', $q$
    INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at, travel_minutes)
    SELECT m.id, 'job', (SELECT max(id) FROM booking), '2026-06-30 06:00+05:30', '2026-06-30 07:00+05:30', 90
    FROM machine m WHERE m.code = 'TR-06' $q$, '23514');

-- ---------- Cash collected in the field (migration 0005) ----------
SELECT pg_temp.expect_error('Field cash must be more than zero', $q$
    INSERT INTO field_cash (job_card_id, amount, collected_by)
    SELECT (SELECT max(id) FROM job_card), 0, id FROM app_user WHERE phone = '9000000002' $q$, '23514');

SELECT pg_temp.expect_error('A handover must name who received the cash', $q$
    INSERT INTO field_cash (job_card_id, amount, collected_by, handed_over_at)
    SELECT (SELECT max(id) FROM job_card), 500, id, now() FROM app_user WHERE phone = '9000000002' $q$, '23514');

SELECT pg_temp.expect_error('Cash cannot be handed over before it was collected', $q$
    INSERT INTO field_cash (job_card_id, amount, collected_by, collected_at, handed_over_at, handed_over_to)
    SELECT (SELECT max(id) FROM job_card), 500, o.id, now(), now() - interval '1 hour', s.id
    FROM app_user o, app_user s WHERE o.phone = '9000000002' AND s.phone = '9000000001' $q$, '23514');

SELECT pg_temp.expect_ok('Cash collected on site is recorded against the job card', $q$
    INSERT INTO field_cash (job_card_id, amount, collected_by)
    SELECT (SELECT max(id) FROM job_card), 500, id FROM app_user WHERE phone = '9000000002' $q$);

-- ---------- Edge cases from the field (migration 0006) ----------
SELECT pg_temp.expect_error('Nobody can be given the old mechanic role', $q$
    INSERT INTO app_user (full_name, phone, role, password_hash)
    VALUES ('Mechanic Test', '9000000004', 'mechanic', 'test-hash') $q$, '22P02');

SELECT pg_temp.expect_ok('A booking keeps the service''s minimum charge, whatever the caller sends', $q$
    DO $do$
    DECLARE v_minimum numeric; v_after_update numeric; v_booking_id bigint;
            v_service_id integer; v_other_service_id integer;
    BEGIN
        INSERT INTO booking (farmer_id, field_id, rental_service_id, season_id, preferred_date, queued_at,
                             quoted_rate, estimated_quantity, created_by, minimum_charge)
        SELECT farmer_id, field_id, rental_service_id, season_id, '2026-07-03', '2026-07-02 08:00+05:30',
               quoted_rate, 0.5, created_by, 1
        FROM booking ORDER BY id LIMIT 1
        RETURNING id, minimum_charge INTO v_booking_id, v_minimum;
        IF v_minimum <> (SELECT minimum_charge FROM rental_service WHERE code = 'tractor_rotavator') THEN
            RAISE EXCEPTION 'minimum % is not the service''s', v_minimum;
        END IF;
        SELECT id INTO v_service_id FROM rental_service WHERE code = 'tractor_rotavator';
        SELECT id INTO v_other_service_id FROM rental_service WHERE id <> v_service_id ORDER BY id LIMIT 1;
        UPDATE rental_service SET minimum_charge = v_minimum + 25 WHERE id = v_service_id;
        UPDATE booking SET minimum_charge = 1 WHERE id = v_booking_id;
        SELECT minimum_charge INTO v_after_update FROM booking WHERE id = v_booking_id;
        IF v_after_update <> v_minimum THEN
            RAISE EXCEPTION 'caller changed the booking snapshot to %', v_after_update;
        END IF;
        UPDATE rental_service SET minimum_charge = 50 WHERE id = v_other_service_id;
        UPDATE booking SET rental_service_id = v_other_service_id, minimum_charge = 1 WHERE id = v_booking_id;
        SELECT minimum_charge INTO v_after_update FROM booking WHERE id = v_booking_id;
        IF v_after_update <> 50 THEN
            RAISE EXCEPTION 'service change took snapshot %, expected 50', v_after_update;
        END IF;
    END $do$ $q$);

SELECT pg_temp.expect_error('A booking made for the farmer must name who made it', $q$
    UPDATE booking SET booked_by_phone = '9876543210'
    WHERE queued_at = '2026-07-02 08:00+05:30' $q$, '23514');

SELECT pg_temp.expect_ok('His son books for him, with his name and phone', $q$
    UPDATE booking SET booked_by_name = 'Vikas Patel (son)', booked_by_phone = '9876543210'
    WHERE queued_at = '2026-07-02 08:00+05:30' $q$);

SELECT pg_temp.expect_ok('TR-08 starts the tiny field from the phone, offline', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, hour_meter_start, client_uuid)
    SELECT b.id, m.id, u.id, '2026-07-03 06:00+05:30', 1200, '6f1c2d3e-0000-4000-8000-000000000001'
    FROM booking b, machine m, app_user u
    WHERE b.queued_at = '2026-07-02 08:00+05:30' AND m.code = 'TR-08' AND u.phone = '9000000002' $q$);

SELECT pg_temp.expect_error('The same card synced twice is saved once', $q$
    UPDATE job_card SET client_uuid = '6f1c2d3e-0000-4000-8000-000000000001'
    WHERE booking_id = (SELECT min(id) FROM booking) $q$, '23505');

SELECT pg_temp.expect_error('A job still running cannot be disputed', $q$
    UPDATE job_card SET farmer_disputed_at = '2026-07-03 06:30+05:30', farmer_dispute_note = 'Not started yet'
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$, '23514');

SELECT pg_temp.expect_ok('The operator finishes at 1200.5 with the field photo', $q$
    UPDATE job_card SET ended_at = '2026-07-03 06:40+05:30', hour_meter_end = 1200.5,
                        finished_field_photo_path = 'uploads/job-tiny.jpg'
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$);

SELECT pg_temp.expect_error('A dispute needs the farmer''s reason', $q$
    UPDATE job_card SET farmer_disputed_at = '2026-07-03 06:45+05:30'
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$, '23514');

SELECT pg_temp.expect_error('A dispute reason cannot hide from the open-dispute index', $q$
    UPDATE job_card SET farmer_dispute_note = 'Missing timestamp'
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$, '23514');

SELECT pg_temp.expect_error('A dispute cannot be dated before the job ended', $q$
    UPDATE job_card SET farmer_disputed_at = '2026-07-03 06:39+05:30',
                        farmer_dispute_note = 'The meter started early'
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$, '23514');

SELECT pg_temp.expect_ok('The farmer disputes: the meter ran during the drive', $q$
    UPDATE job_card SET farmer_disputed_at = '2026-07-03 06:45+05:30',
                        farmer_dispute_note = 'Meter ran while driving in; only 20 minutes in the field'
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$);

SELECT pg_temp.expect_error('A confirmation cannot come before the dispute', $q$
    UPDATE job_card SET farmer_confirmed_at = '2026-07-03 06:44+05:30'
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$, '23514');

SELECT pg_temp.expect_ok('Office corrects the reading to 1200.3 and the farmer confirms; the dispute stays as history', $q$
    UPDATE job_card SET hour_meter_end = 1200.3, farmer_confirmed_at = '2026-07-03 11:00+05:30'
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$);

-- A missing reason is refused, not only a blank one (each of these was allowed before 0005).
SELECT pg_temp.expect_error('Jumping the queue with a name but no reason at all is refused', $q$
    UPDATE booking SET queue_priority = 5, queue_override_reason = NULL,
        queue_override_by = (SELECT id FROM app_user WHERE phone = '9000000001')
    WHERE queued_at = '2026-07-02 08:00+05:30' $q$, '23514');

SELECT pg_temp.expect_error('Cancelling with no reason at all is refused', $q$
    UPDATE booking SET status = 'cancelled' WHERE queued_at = '2026-07-02 08:00+05:30' $q$, '23514');

SELECT pg_temp.expect_error('Stuck time with no reason at all is refused', $q$
    UPDATE job_card SET downtime_minutes = 5
    WHERE client_uuid = '6f1c2d3e-0000-4000-8000-000000000001' $q$, '23514');

SELECT pg_temp.expect_error('A damage charge with no note at all is refused', $q$
    UPDATE tool_checkout SET damage_charge = 100, damage_note = NULL
    WHERE tool_id = (SELECT id FROM tool WHERE code = 'SPR-01') $q$, '23514');

SELECT pg_temp.expect_error('Voiding a bill with no reason at all is refused', $q$
    INSERT INTO invoice (invoice_no, farmer_id, due_on, is_void, created_by)
    SELECT 'CHECK/VOID/1', id, current_date, true, (SELECT id FROM app_user WHERE phone = '9000000001')
    FROM farmer WHERE phone = '9000000010' $q$, '23514');

SELECT pg_temp.expect_error('A UPI payment with no reference at all is refused', $q$
    INSERT INTO payment (farmer_id, amount, method, received_by)
    SELECT id, 500, 'upi', (SELECT id FROM app_user WHERE phone = '9000000001')
    FROM farmer WHERE phone = '9000000010' $q$, '23514');

-- ---------- Owner dashboard by period (migration 0007) ----------
INSERT INTO check_result
SELECT 'Over all days, profit by period matches machine_profit', count(*) = 0, count(*) || ' machines differ'
FROM machine_profit p
JOIN machine_profit_between('-infinity', 'infinity') b USING (machine_id)
WHERE (p.income, p.diesel_cost, p.repair_cost, p.other_cost, p.profit, p.hours_worked)
      IS DISTINCT FROM (b.income, b.diesel_cost, b.repair_cost, b.other_cost, b.profit, b.hours_worked);

INSERT INTO check_result
SELECT 'Two halves of a season add up to the whole season', count(*) = 0, count(*) || ' machines differ'
FROM machine_profit_between('2026-06-01', '2026-10-31') whole
JOIN machine_profit_between('2026-06-01', '2026-08-15') first_half USING (machine_id)
JOIN machine_profit_between('2026-08-16', '2026-10-31') second_half USING (machine_id)
WHERE (whole.income, whole.profit, whole.hours_worked, whole.booked_hours, whole.jobs)
      IS DISTINCT FROM (first_half.income + second_half.income, first_half.profit + second_half.profit,
                        first_half.hours_worked + second_half.hours_worked,
                        first_half.booked_hours + second_half.booked_hours, first_half.jobs + second_half.jobs);

INSERT INTO check_result
SELECT 'A month with no work shows every machine idle at zero', bool_and(income = 0 AND profit = 0 AND jobs = 0),
       count(*) || ' machines'
FROM machine_profit_between('2000-01-01', '2000-01-31');

-- ---------- Migration 0009: a service interval for each machine ----------
INSERT INTO machine (code, machine_type_id, engine_hours, last_service_engine_hours, service_interval_hours)
SELECT x.code, mt.id, 195, 100, x.hours
FROM (VALUES ('OWN-100', 100), ('OWN-90', 90)) AS x(code, hours)
JOIN machine_type mt ON mt.code = 'tractor';
INSERT INTO machine (code, machine_type_id, engine_hours, last_service_engine_hours)
SELECT 'OWN-TYPE', id, 195, 100 FROM machine_type WHERE code = 'tractor';

SELECT pg_temp.expect_error('An implement with no engine cannot have a service interval',
    $$INSERT INTO machine (code, machine_type_id, service_interval_hours)
      SELECT 'IMPL-X', id, 100 FROM machine_type WHERE code = 'rotavator'$$, '23514');
SELECT pg_temp.expect_error('A service interval must be more than 0',
    $$UPDATE machine SET service_interval_hours = 0 WHERE code = 'OWN-100'$$, '23514');

INSERT INTO check_result
SELECT 'A machine counts hours against its own interval (95 h run: 100 h interval is not due, 90 h interval is)',
       bool_and(d.is_due = (d.code = 'OWN-90')), string_agg(d.code || ' due=' || d.is_due, ', ' ORDER BY d.code)
FROM machine_service_due d WHERE d.code IN ('OWN-100', 'OWN-90');

INSERT INTO check_result
SELECT 'Hours left use the machine''s own interval, and the machine type''s when it has none',
       max(hours_left) FILTER (WHERE code = 'OWN-100') = 5
       AND max(hours_left) FILTER (WHERE code = 'OWN-TYPE') = 155,
       string_agg(code || ' left=' || hours_left, ', ' ORDER BY code)
FROM machine_service_budget WHERE code IN ('OWN-100', 'OWN-TYPE');

-- ---------- Partner equipment and wallet (migration 0010) ----------
INSERT INTO app_user (full_name, phone, role, password_hash) VALUES ('Partner Test', '9000000004', 'partner', 'test-hash');
INSERT INTO partner (user_id, upi_id) SELECT id, 'partner.test@upi' FROM app_user WHERE phone = '9000000004';

SELECT pg_temp.expect_error('Only a user with the partner role can be a partner',
    $$INSERT INTO partner (user_id) SELECT id FROM app_user WHERE phone = '9000000001'$$, '23503');

CREATE FUNCTION pg_temp.listing(type_code text, extra text) RETURNS text AS $$
    SELECT format($q$INSERT INTO partner_equipment
        (partner_id, machine_type_id, make_model, quantity, condition, engine_hours, last_service_engine_hours,
         last_service_on, status, partner_share_percent, reviewed_by, reviewed_at, reject_reason)
        SELECT u.id, mt.id, 'Test make', 1, 'good', %s FROM app_user u, machine_type mt
        WHERE u.phone = '9000000004' AND mt.code = %L$q$, extra, type_code)
$$ LANGUAGE sql;

SELECT pg_temp.expect_ok('A partner lists a tractor with its meter and last service',
    pg_temp.listing('tractor', $$500, 450, current_date - 10, 'pending', NULL, NULL, NULL, NULL$$));
SELECT pg_temp.expect_error('An implement has no meter or service',
    pg_temp.listing('rotavator', $$500, NULL, NULL, 'pending', NULL, NULL, NULL, NULL$$), '23514');
SELECT pg_temp.expect_error('The last service cannot be past the meter',
    pg_temp.listing('tractor', $$500, 600, NULL, 'pending', NULL, NULL, NULL, NULL$$), '23514');
SELECT pg_temp.expect_error('The last service cannot be in the future',
    pg_temp.listing('tractor', $$500, 450, current_date + 2, 'pending', NULL, NULL, NULL, NULL$$), '23514');
SELECT pg_temp.expect_error('An approval sets the partner''s share',
    pg_temp.listing('tractor', $$NULL, NULL, NULL, 'approved', NULL, u.id, now(), NULL$$), '23514');
SELECT pg_temp.expect_error('A rejection gives a reason',
    pg_temp.listing('tractor', $$NULL, NULL, NULL, 'rejected', NULL, u.id, now(), '  '$$), '23514');
SELECT pg_temp.expect_error('A review names who reviewed it',
    pg_temp.listing('tractor', $$NULL, NULL, NULL, 'approved', 70, NULL, NULL, NULL$$), '23514');

-- Staff approve the tractor at a 70% share; the demo fleet's TR-01 stands in for its unit.
UPDATE partner_equipment SET status = 'approved', partner_share_percent = 70,
       reviewed_by = (SELECT id FROM app_user WHERE phone = '9000000001'), reviewed_at = now()
WHERE partner_id = (SELECT id FROM app_user WHERE phone = '9000000004');
UPDATE machine SET partner_equipment_id = (SELECT max(id) FROM partner_equipment) WHERE code = 'TR-01';

SELECT pg_temp.expect_error('A reviewed listing and its share never change',
    $$UPDATE partner_equipment SET partner_share_percent = 90 WHERE id = (SELECT max(id) FROM partner_equipment)$$,
    '23514');

INSERT INTO check_result
SELECT 'A billed job on TR-01 and a rotavator earns the partner 70% of half the bill',
       count(*) > 0 AND bool_and(machines = 2 AND partner_amount = round(line_amount / 2 * 0.70, 2)),
       count(*) || ' lines, ₹' || coalesce(sum(partner_amount), 0) || ' earned'
FROM partner_wallet_line WHERE machine_code = 'TR-01';

SELECT pg_temp.expect_error('A UPI payout needs a reference',
    $$INSERT INTO partner_payout (partner_id, amount, paid_on, method, recorded_by)
      SELECT id, 100, current_date, 'upi', id FROM app_user WHERE phone = '9000000004'$$, '23514');
INSERT INTO partner_payout (partner_id, amount, paid_on, method, recorded_by)
SELECT id, 100, current_date, 'cash', id FROM app_user WHERE phone = '9000000004';

INSERT INTO check_result
SELECT 'The wallet balance is what the lines earned less what was paid out',
       w.earned = (SELECT sum(partner_amount) FROM partner_wallet_line l WHERE l.partner_id = w.partner_id)
       AND w.paid_out = 100 AND w.balance = w.earned - 100,
       'earned ₹' || w.earned || ', paid ₹' || w.paid_out || ', balance ₹' || w.balance
FROM partner_wallet w JOIN app_user u ON u.id = w.partner_id WHERE u.phone = '9000000004';

-- ---------- Migration 0011: farmer logins ----------
INSERT INTO app_user (full_name, phone, role, password_hash) VALUES
    ('Farmer Login A', '9000000081', 'farmer', 'test-hash'),
    ('Farmer Login B', '9000000082', 'farmer', 'test-hash'),
    ('Not A Farmer',   '9000000083', 'staff',  'test-hash');
INSERT INTO farmer_account (user_id, farmer_id)
SELECT u.id, (SELECT min(id) FROM farmer) FROM app_user u WHERE u.phone = '9000000081';

SELECT pg_temp.expect_error('A farmer has at most one login',
    $$INSERT INTO farmer_account (user_id, farmer_id)
      SELECT id, (SELECT min(id) FROM farmer) FROM app_user WHERE phone = '9000000082'$$, '23505');
SELECT pg_temp.expect_error('Only a user with the farmer role can be linked to a farmer',
    $$INSERT INTO farmer_account (user_id, farmer_id)
      SELECT id, (SELECT max(id) FROM farmer) FROM app_user WHERE phone = '9000000083'$$, '23503');

-- ---------- Migration 0012: payments a farmer reports ----------
INSERT INTO payment_claim (farmer_id, amount, reference) SELECT min(id), 100, 'CHECKREF0001' FROM farmer;
INSERT INTO payment (farmer_id, amount, method, reference, received_by)
SELECT (SELECT min(id) FROM farmer), 100, 'upi', 'CHECKREF0002', (SELECT min(id) FROM app_user);

INSERT INTO check_result
SELECT 'A payment waiting for the office does not change the khata', total_paid =
       (SELECT coalesce(sum(p.amount), 0) FROM payment p WHERE p.farmer_id = fb.farmer_id), 'paid ' || total_paid
FROM farmer_balance fb WHERE fb.farmer_id = (SELECT min(id) FROM farmer);

SELECT pg_temp.expect_error('A UPI reference cannot be reported twice',
    $$INSERT INTO payment_claim (farmer_id, amount, reference) SELECT max(id), 50, 'CHECKREF0001' FROM farmer$$, '23505');
SELECT pg_temp.expect_error('A UPI reference cannot be recorded twice, even typed with spaces or small letters',
    $$INSERT INTO payment (farmer_id, amount, method, reference, received_by)
      SELECT (SELECT max(id) FROM farmer), 50, 'upi', 'checkref 0002', (SELECT min(id) FROM app_user)$$, '23505');
SELECT pg_temp.expect_error('An accepted payment claim needs its payment',
    $$UPDATE payment_claim SET status = 'accepted', reviewed_at = now(),
        reviewed_by = (SELECT min(id) FROM app_user) WHERE reference = 'CHECKREF0001'$$, '23514');
SELECT pg_temp.expect_error('A rejected payment claim needs a reason',
    $$UPDATE payment_claim SET status = 'rejected', reviewed_at = now(),
        reviewed_by = (SELECT min(id) FROM app_user) WHERE reference = 'CHECKREF0001'$$, '23514');

-- ---------- Migration 0013: sessions that can be ended ----------
INSERT INTO check_result
SELECT 'A new user starts at session version 1', session_version = 1, 'version ' || session_version
FROM app_user WHERE phone = '9000000081';
SELECT pg_temp.expect_error('A session version never goes below 1',
    $$UPDATE app_user SET session_version = 0 WHERE phone = '9000000081'$$, '23514');

-- ---------- Migration 0015: staff and operator sign-up requests ----------
INSERT INTO signup_request (full_name, phone, role) VALUES
    ('Request Staff', '9100000011', 'staff'),
    ('Request Operator', '9100000012', 'operator');
SELECT pg_temp.expect_error('A sign-up request cannot ask for the owner role',
    $$INSERT INTO signup_request (full_name, phone, role) VALUES ('X', '9100000013', 'owner')$$, '23514');
SELECT pg_temp.expect_error('A sign-up request cannot ask for the partner role',
    $$INSERT INTO signup_request (full_name, phone, role) VALUES ('X', '9100000013', 'partner')$$, '23514');
SELECT pg_temp.expect_error('Only one request per phone can wait',
    $$INSERT INTO signup_request (full_name, phone, role) VALUES ('Again', '9100000011', 'staff')$$, '23505');
SELECT pg_temp.expect_error('A rejection needs a reason',
    $$UPDATE signup_request SET status = 'rejected', reviewed_by = (SELECT id FROM app_user WHERE phone = '9000000001'), reviewed_at = now()
      WHERE phone = '9100000011'$$, '23514');
SELECT pg_temp.expect_error('An approval must name the account it created',
    $$UPDATE signup_request SET status = 'approved', reviewed_by = (SELECT id FROM app_user WHERE phone = '9000000001'), reviewed_at = now()
      WHERE phone = '9100000011'$$, '23514');
SELECT pg_temp.expect_error('A request cannot be edited while it waits',
    $$UPDATE signup_request SET role = 'staff' WHERE phone = '9100000012'$$, '23514');
SELECT pg_temp.expect_ok('A rejection with a reason is allowed',
    $$UPDATE signup_request SET status = 'rejected', reviewed_by = (SELECT id FROM app_user WHERE phone = '9000000001'), reviewed_at = now(),
             reject_reason = 'Not known to us' WHERE phone = '9100000011'$$);
SELECT pg_temp.expect_error('A decided request is final',
    $$UPDATE signup_request SET status = 'pending', reviewed_by = NULL, reviewed_at = NULL, reject_reason = NULL
      WHERE phone = '9100000011'$$, '23514');
SELECT pg_temp.expect_ok('A rejected phone can ask again',
    $$INSERT INTO signup_request (full_name, phone, role) VALUES ('Request Staff', '9100000011', 'staff')$$);

-- ---------- Migration 0016: the machine's engine hours follow the meter the operator reads ----------
INSERT INTO booking (farmer_id, field_id, rental_service_id, season_id, crop, preferred_date, queued_at, quoted_rate, estimated_quantity, created_by)
SELECT f.id, fl.id, rs.id, s.id, 'soybean', DATE '2026-06-29', TIMESTAMPTZ '2026-06-28 07:00+05:30', 1000, 2,
       (SELECT id FROM app_user WHERE phone = '9000000001')
FROM farmer f JOIN field fl ON fl.farmer_id = f.id
JOIN rental_service rs ON rs.code = 'tractor_rotavator'
JOIN season s ON s.name = 'Kharif 2026'
WHERE f.phone = '9000000011';

SELECT pg_temp.expect_error('A start reading 500 hours above the machine meter is refused as a typing slip', $q$
    INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end)
    SELECT b.id, m.id, u.id, '2026-06-29 06:00+05:30', '2026-06-29 09:00+05:30', m.engine_hours + 501, m.engine_hours + 504
    FROM booking b, machine m, app_user u
    WHERE b.queued_at = '2026-06-28 07:00+05:30' AND m.code = 'TR-05' AND u.phone = '9000000002' $q$, '23514');

SELECT pg_temp.expect_ok('After a job the machine record equals the meter the operator read at the end', $q$
    DO $do$
    DECLARE after numeric; typed numeric;
    BEGIN
        INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end)
        SELECT b.id, m.id, u.id, '2026-06-29 06:00+05:30', '2026-06-29 09:00+05:30', m.engine_hours + 50, m.engine_hours + 53
        FROM booking b, machine m, app_user u
        WHERE b.queued_at = '2026-06-28 07:00+05:30' AND m.code = 'TR-05' AND u.phone = '9000000002';
        SELECT jc.hour_meter_end INTO typed FROM job_card jc JOIN machine m ON m.id = jc.machine_id
        WHERE m.code = 'TR-05' AND jc.started_at = '2026-06-29 06:00+05:30';
        SELECT engine_hours INTO after FROM machine WHERE code = 'TR-05';
        IF after <> typed THEN RAISE EXCEPTION 'record is %, the operator read %', after, typed; END IF;
    END $do$ $q$);

SELECT pg_temp.expect_ok('An earlier card arriving late, or a card sent again, does not add its hours twice', $q$
    DO $do$
    DECLARE before numeric; after numeric;
    BEGIN
        SELECT engine_hours INTO before FROM machine WHERE code = 'TR-05';
        UPDATE job_card SET hour_meter_end = hour_meter_end
        WHERE machine_id = (SELECT id FROM machine WHERE code = 'TR-05')
          AND started_at IN ('2026-06-29 06:00+05:30', '2026-06-28 06:00+05:30');
        SELECT engine_hours INTO after FROM machine WHERE code = 'TR-05';
        IF after <> before THEN RAISE EXCEPTION 'record moved by %', after - before; END IF;
    END $do$ $q$);

SELECT pg_temp.expect_ok('A farmer-confirmed card sent again leaves the record where it was', $q$
    DO $do$
    DECLARE before numeric; after numeric;
    BEGIN
        SELECT engine_hours INTO before FROM machine WHERE code = 'TR-05';
        UPDATE job_card SET farmer_confirmed_at = now(), finished_field_photo_path = 'photo.jpg'
        WHERE machine_id = (SELECT id FROM machine WHERE code = 'TR-05') AND started_at = '2026-06-29 06:00+05:30';
        UPDATE job_card SET hour_meter_end = hour_meter_end
        WHERE machine_id = (SELECT id FROM machine WHERE code = 'TR-05') AND started_at = '2026-06-29 06:00+05:30';
        SELECT engine_hours INTO after FROM machine WHERE code = 'TR-05';
        IF after <> before THEN RAISE EXCEPTION 'record moved by %', after - before; END IF;
    END $do$ $q$);

-- ---------- Migration 0017 ----------
SELECT pg_temp.expect_ok('A true reading over the allocated hours is accepted: 5 meter hours in 3 clock hours', $q$
    UPDATE job_card SET ended_at = started_at + interval '3 hours', hour_meter_end = hour_meter_start + 5
    WHERE started_at = '2026-06-29 06:00+05:30' AND machine_id = (SELECT id FROM machine WHERE code = 'TR-05') $q$);

SELECT pg_temp.expect_error('A short job cannot read a slipped digit: 99 meter hours in 2 clock hours', $q$
    UPDATE job_card SET ended_at = started_at + interval '2 hours', hour_meter_end = hour_meter_start + 99
    WHERE started_at = '2026-06-29 06:00+05:30' AND machine_id = (SELECT id FROM machine WHERE code = 'TR-05') $q$, '23514');

SELECT pg_temp.expect_error('Meter hours far above the work are refused, whatever the allocated hours: 6 in 3', $q$
    UPDATE job_card SET ended_at = started_at + interval '3 hours', hour_meter_end = hour_meter_start + 6
    WHERE started_at = '2026-06-29 06:00+05:30' AND machine_id = (SELECT id FROM machine WHERE code = 'TR-05') $q$, '23514');

-- ---------- Migration 0018: login sessions ----------
SELECT pg_temp.expect_ok('A sign-in session can be saved',
    $$INSERT INTO login_session (user_id, token_hash)
      VALUES ((SELECT id FROM app_user WHERE phone = '9000000001'), repeat('a', 64))$$);
SELECT pg_temp.expect_error('A session keeps a SHA-256, not the token id itself',
    $$INSERT INTO login_session (user_id, token_hash)
      VALUES ((SELECT id FROM app_user WHERE phone = '9000000001'), 'plain-token-id')$$, '23514');
SELECT pg_temp.expect_error('A session belongs to a real user',
    $$INSERT INTO login_session (user_id, token_hash) VALUES (999999, repeat('a', 64))$$, '23503');
SELECT pg_temp.expect_error('A swapped-out id comes with the time it was swapped',
    $$INSERT INTO login_session (user_id, token_hash, previous_hashes)
      VALUES ((SELECT id FROM app_user WHERE phone = '9000000001'), repeat('a', 64), ARRAY[repeat('b', 64)])$$, '23514');

-- ---------- Results ----------
\echo
\echo '== Constraint checks =='
SELECT CASE WHEN passed THEN 'PASS' ELSE 'FAIL' END AS result, test, detail FROM check_result;

\echo '== Bill follows the job card (expect 3.5 billable hours = ₹3,500; the 0.3-hour tiny field bills the ₹1,000 minimum) =='
SELECT billing_unit, meter_hours, downtime_hours, billable_quantity, quoted_rate, minimum_charge,
       minimum_charge_adjustment, billable_amount
FROM job_card_billable ORDER BY job_card_id;

\echo '== Deposit settlement (expect 3 late days, ₹900 late fee, ₹400 damage, ₹0 refund, ₹300 to khata) =='
SELECT late_days, late_fee, damage_charge, deposit_amount, refund_due, shortfall_to_khata FROM tool_checkout_settlement;

\echo '== Service due by engine hours (expect harvesters 80 hours overdue) =='
SELECT code, hours_since_service, service_interval_hours, hours_overdue, is_due FROM machine_service_due WHERE is_due;

\echo '== Service budget (expect TR-01 meter at 1204.5 from its job card, TR-03 reset with 8 hours booked, TR-05 and CH-01 overdue) =='
SELECT code, service_interval_hours, hours_since_service, planned_hours, hours_left
FROM machine_service_budget WHERE code IN ('TR-01', 'TR-03', 'TR-05', 'CH-01') ORDER BY code;

\echo '== Fair queue =='
SELECT queue_position, booking_id, queued_at, queue_priority, queue_override_reason FROM booking_queue;

ROLLBACK;
