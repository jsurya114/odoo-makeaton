-- Issue #25: run only in an EMPTY disposable database with psql ON_ERROR_STOP.
-- Exercise a populated 0001 -> 0002 upgrade, separately from the 17 clean checks.
\set ON_ERROR_STOP on
\ir ../migrations/0001_initial_schema.sql
\ir ../seeds/0001_reference_data.sql

BEGIN;
INSERT INTO app_user (full_name, phone, role, password_hash, hourly_wage, is_active) VALUES
    ('Staff Upgrade', '9000000091', 'office', 'test-hash', NULL, true),
    ('Operator Upgrade', '9000000092', 'operator', 'test-hash', 150, true),
    ('Mechanic Upgrade', '9000000093', 'mechanic', 'test-hash', NULL, true),
    ('Inactive Staff Upgrade', '9000000094', 'office', 'test-hash', NULL, false);
INSERT INTO village (district_id, name, latitude, longitude)
SELECT id, 'Upgrade Village', 22.7, 75.8 FROM district WHERE name = 'Indore';
INSERT INTO farmer (full_name, phone, village_id)
SELECT 'Upgrade Farmer', '9000000096', id FROM village WHERE name = 'Upgrade Village';
INSERT INTO booking (farmer_id, rental_service_id, season_id, preferred_date, queued_at, quoted_rate, estimated_quantity, created_by)
SELECT f.id, s.id, season.id, DATE '2026-06-20', now(), 1000, 1, u.id
FROM farmer f, rental_service s, season, app_user u
WHERE f.phone = '9000000096' AND s.code = 'tractor_rotavator'
    AND season.name = 'Kharif 2026' AND u.phone = '9000000091';
INSERT INTO operator_schedule (operator_id, kind, starts_at, ends_at)
SELECT id, 'leave', '2026-06-01 00:00+05:30', '2026-06-02 00:00+05:30'
FROM app_user WHERE phone = '9000000092';
INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, hour_meter_start)
SELECT b.id, m.id, u.id, '2026-06-20 06:00+05:30', 1000
FROM booking b, machine m, app_user u WHERE m.code = 'TR-01' AND u.phone = '9000000092';
INSERT INTO operator_payout (operator_id, period_start, period_end, hours, amount)
SELECT id, '2026-06-01', '2026-06-30', 1, 150 FROM app_user WHERE phone = '9000000092';
INSERT INTO maintenance_event (machine_id, kind, reported_by, engine_hours, description, mechanic_id)
SELECT m.id, 'repair', staff.id, 1000, 'Upgrade fixture', mechanic.id
FROM machine m, app_user staff, app_user mechanic
WHERE m.code = 'TR-01' AND staff.phone = '9000000091' AND mechanic.phone = '9000000093';
INSERT INTO audit_log (actor_id, action, entity, entity_id)
SELECT u.id, 'maintenance.reported', 'maintenance_event', e.id
FROM app_user u, maintenance_event e WHERE u.phone = '9000000093';
COMMIT;

\ir ../migrations/0002_roles_staff_partner.sql

BEGIN;
CREATE TEMP TABLE role_result (test text, passed boolean NOT NULL) ON COMMIT DROP;
CREATE FUNCTION pg_temp.role_rejects(stmt text, expected text) RETURNS boolean AS $$
BEGIN
    EXECUTE stmt;
    RETURN false;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE = expected;
END $$ LANGUAGE plpgsql;
INSERT INTO app_user (full_name, phone, role, password_hash)
VALUES ('Partner Upgrade', '9000000095', 'partner', 'test-hash');

INSERT INTO role_result VALUES
('exact role enum', (SELECT array_agg(enumlabel::text ORDER BY enumsortorder) = ARRAY['owner','staff','operator','partner'] FROM pg_enum WHERE enumtypid = 'user_role'::regtype)),
('active office account preserved as staff', EXISTS (SELECT 1 FROM app_user WHERE phone = '9000000091' AND role = 'staff' AND is_active)),
('inactive office account stays inactive', EXISTS (SELECT 1 FROM app_user WHERE phone = '9000000094' AND role = 'staff' AND NOT is_active)),
('mechanic login disabled without deleting identity', EXISTS (SELECT 1 FROM app_user WHERE phone = '9000000093' AND role = 'staff' AND NOT is_active)),
('mechanic contact preserved as text', EXISTS (SELECT 1 FROM maintenance_event WHERE mechanic_contact = 'Mechanic Upgrade (9000000093)')),
('mechanic account foreign key removed', NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'maintenance_event' AND column_name = 'mechanic_id')),
('audit actor remains linked', EXISTS (SELECT 1 FROM audit_log a JOIN app_user u ON u.id = a.actor_id WHERE u.phone = '9000000093')),
('operator calendar retained', (SELECT count(*) = 1 FROM operator_schedule WHERE operator_role = 'operator')),
('job card retained', (SELECT count(*) = 1 FROM job_card WHERE operator_role = 'operator')),
('payout retained', (SELECT count(*) = 1 FROM operator_payout WHERE operator_role = 'operator')),
('all four role columns use new enum', (SELECT count(*) = 4 FROM pg_attribute WHERE atttypid = 'user_role'::regtype AND NOT attisdropped AND attrelid IN ('app_user'::regclass, 'operator_schedule'::regclass, 'job_card'::regclass, 'operator_payout'::regclass))),
('old enum removed', to_regtype('user_role_old') IS NULL),
('all three operator defaults restored', (SELECT count(*) = 3 FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum WHERE a.attname = 'operator_role' AND pg_get_expr(d.adbin, d.adrelid) = '''operator''::user_role')),
('partner enum is available', EXISTS (SELECT 1 FROM app_user WHERE phone = '9000000095' AND role = 'partner')),
('staff refused on operator calendar', pg_temp.role_rejects($q$UPDATE operator_schedule SET operator_id = (SELECT id FROM app_user WHERE phone = '9000000091')$q$, '23503')),
('partner refused as job operator', pg_temp.role_rejects($q$UPDATE job_card SET operator_id = (SELECT id FROM app_user WHERE phone = '9000000095')$q$, '23503')),
('staff refused as payout operator', pg_temp.role_rejects($q$UPDATE operator_payout SET operator_id = (SELECT id FROM app_user WHERE phone = '9000000091')$q$, '23503')),
('office enum no longer accepted', pg_temp.role_rejects($q$SELECT 'office'::user_role$q$, '22P02')),
('mechanic enum no longer accepted', pg_temp.role_rejects($q$SELECT 'mechanic'::user_role$q$, '22P02')),
('operator wage guard retained', pg_temp.role_rejects($q$INSERT INTO app_user(full_name,phone,role,password_hash) VALUES ('Missing Wage','9000000097','operator','test-hash')$q$, '23514'));

SELECT CASE WHEN passed THEN 'PASS' ELSE 'FAIL' END AS result, test FROM role_result;
SELECT count(*) FILTER (WHERE passed) AS passed, count(*) AS total FROM role_result;
DO $$
DECLARE failures text;
BEGIN
    SELECT string_agg(test, ', ') INTO failures FROM role_result WHERE NOT passed;
    IF failures IS NOT NULL THEN RAISE EXCEPTION 'Role upgrade checks failed: %', failures; END IF;
END $$;
ROLLBACK;
