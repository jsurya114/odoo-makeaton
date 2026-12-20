-- =====================================================================
-- Demo data (issue #3): 40 villages, 1,200 farmers and their fields, staff and
-- operators, last season's work and money, and today's queue for the demo script
-- (docs/implementation-plan.md §6). Runs after the reference seeds.
--
-- Generated in SQL, not typed in: setseed() makes random() repeat, so every reset
-- gives the same farmers, jobs and bills. Values marked ASSUMPTION are made up.
--
-- Today's rows are dated from the current date in India, so the queue, the
-- overdue sprayer and the job in the field stay current on the day of the demo.
-- Last season (Kharif 2026 and Rabi up to 15 December) has fixed dates.
--
-- db/checks/check_constraints.sql runs on this data (db:reset, CI and the
-- closing scene), so the data leaves room for its fixtures:
--   * phones 9000000001-03 and 9000000010-11, and sprayer SPR-01, are never used;
--   * today's queued bookings are inserted first: the checks write a job card
--     for (SELECT min(id) FROM booking), so that booking must have none;
--   * TR-03, TR-05 and TR-06 have no open jobs: the checks expect exact hours
--     left or planned;
--   * no machine works from 18 June to 1 July or on 20 October (check dates).
--
-- CH-01 and CH-02 start 80 hours past their service (reference seed), so
-- migration 0003 refuses any new calendar block for them. Their harvest jobs
-- therefore have job cards and bills but no calendar blocks.
--
-- Demo sign-in, local only: every seeded user's PIN is 1234 (bcrypt hash below).
-- =====================================================================

BEGIN;

DO $$ BEGIN PERFORM setseed(0.19); END $$;

-- ---------- Helpers, dropped with the session ----------

-- A local time in India on a given day.
CREATE OR REPLACE FUNCTION pg_temp.demo_at(p_day date, p_time time) RETURNS timestamptz
LANGUAGE sql IMMUTABLE AS $$ SELECT (p_day + p_time) AT TIME ZONE 'Asia/Kolkata' $$;

CREATE OR REPLACE FUNCTION pg_temp.demo_today() RETURNS date
LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date $$;

CREATE OR REPLACE FUNCTION pg_temp.demo_user(p_phone text) RETURNS bigint
LANGUAGE sql STABLE AS $$ SELECT id FROM app_user WHERE phone = p_phone $$;

-- The rate the farmer would be quoted: the group's agreed rate, else the standard one.
CREATE OR REPLACE FUNCTION pg_temp.demo_rate(p_service text, p_farmer bigint, p_day date) RETURNS numeric
LANGUAGE sql STABLE AS $$
    SELECT rc.rate
    FROM rate_card rc
    JOIN rental_service rs ON rs.id = rc.rental_service_id
    WHERE rs.code = p_service
      AND daterange(rc.valid_from, rc.valid_to, '[]') @> p_day
      AND (rc.farmer_group_id IS NULL
           OR rc.farmer_group_id = (SELECT farmer_group_id FROM farmer WHERE id = p_farmer))
    ORDER BY rc.farmer_group_id NULLS LAST
    LIMIT 1
$$;

-- The season a day falls in; after the last season, the last season.
CREATE OR REPLACE FUNCTION pg_temp.demo_season(p_day date) RETURNS smallint
LANGUAGE sql STABLE AS $$
    SELECT id FROM season
    ORDER BY daterange(starts_on, ends_on, '[]') @> p_day DESC, ends_on DESC
    LIMIT 1
$$;

-- A message as the farmer reads it: the template with {placeholders} filled in.
CREATE OR REPLACE FUNCTION pg_temp.demo_message(p_code text, p_language language_code, p_values jsonb)
RETURNS text
LANGUAGE plpgsql STABLE AS $$
DECLARE
    v_body  text;
    v_key   text;
    v_value text;
BEGIN
    SELECT body INTO STRICT v_body FROM message_template WHERE code = p_code AND language = p_language;
    FOR v_key, v_value IN SELECT key, value FROM jsonb_each_text(p_values) LOOP
        v_body := replace(v_body, '{' || v_key || '}', v_value);
    END LOOP;
    RETURN v_body;
END $$;

-- ---------- Places: 40 villages in the three districts ----------
-- ASSUMPTION: coordinates are approximate; they only drive travel-time estimates.
INSERT INTO village (district_id, name, name_hi, latitude, longitude)
SELECT d.id, v.name, v.name_hi, v.latitude, v.longitude
FROM (VALUES
    ('Indore', 'Rau',              'राऊ',            22.637, 75.811),
    ('Indore', 'Mhow',             'महू',            22.553, 75.759),
    ('Indore', 'Sanwer',           'सांवेर',          22.975, 75.827),
    ('Indore', 'Depalpur',         'देपालपुर',        22.851, 75.543),
    ('Indore', 'Betma',            'बेटमा',           22.685, 75.616),
    ('Indore', 'Hatod',            'हातोद',           22.796, 75.737),
    ('Indore', 'Kampel',           'कंपेल',           22.627, 76.017),
    ('Indore', 'Manpur',           'मानपुर',          22.432, 75.621),
    ('Indore', 'Simrol',           'सिमरोल',          22.538, 75.912),
    ('Indore', 'Gautampura',       'गौतमपुरा',        22.987, 75.519),
    ('Indore', 'Chandrawatiganj',  'चंद्रावतीगंज',     22.970, 75.640),
    ('Indore', 'Kshipra',          'क्षिप्रा',          22.850, 75.970),
    ('Indore', 'Pigdambar',        'पिगडंबर',         22.620, 75.790),
    ('Indore', 'Kanadia',          'कनाड़िया',         22.730, 75.950),
    ('Dewas',  'Sonkatch',         'सोनकच्छ',         22.970, 76.350),
    ('Dewas',  'Tonk Khurd',       'टोंक खुर्द',        23.100, 76.200),
    ('Dewas',  'Kannod',           'कन्नौद',          22.670, 76.740),
    ('Dewas',  'Bagli',            'बागली',           22.640, 76.350),
    ('Dewas',  'Hatpipliya',       'हाटपिपल्या',       22.720, 76.250),
    ('Dewas',  'Khategaon',        'खातेगांव',         22.600, 76.910),
    ('Dewas',  'Pipalrawan',       'पिपलरावां',        23.030, 76.430),
    ('Dewas',  'Barotha',          'बरोठा',           23.080, 76.030),
    ('Dewas',  'Bhaurasa',         'भौंरासा',          23.030, 76.270),
    ('Dewas',  'Satwas',           'सतवास',           22.530, 76.680),
    ('Dewas',  'Chapda',           'चापड़ा',           22.800, 76.350),
    ('Dewas',  'Nevri',            'नेवरी',            22.730, 76.430),
    ('Dewas',  'Udainagar',        'उदयनगर',          22.550, 76.120),
    ('Dhar',   'Badnawar',         'बदनावर',          23.020, 75.230),
    ('Dhar',   'Sardarpur',        'सरदारपुर',         22.660, 74.970),
    ('Dhar',   'Manawar',          'मनावर',           22.230, 75.080),
    ('Dhar',   'Kukshi',           'कुक्षी',           22.200, 74.750),
    ('Dhar',   'Dharampuri',       'धरमपुरी',         22.160, 75.340),
    ('Dhar',   'Nalchha',          'नालछा',           22.430, 75.420),
    ('Dhar',   'Tirla',            'तिरला',           22.570, 75.380),
    ('Dhar',   'Rajgarh',          'राजगढ़',           22.680, 74.940),
    ('Dhar',   'Kesur',            'केसूर',            22.850, 75.250),
    ('Dhar',   'Dahi',             'डही',             22.110, 74.580),
    ('Dhar',   'Bagh',             'बाग',             22.360, 74.790),
    ('Dhar',   'Gandhwani',        'गंधवानी',          22.330, 75.000),
    ('Dhar',   'Sagore',           'सागौर',           22.700, 75.550)
) AS v(district, name, name_hi, latitude, longitude)
JOIN district d ON d.name = v.district;

-- ---------- People: owner, staff, partner and operators ----------
-- Operators 30-37 drive TR-01 to TR-08; 38 and 39 drive CH-01 and CH-02.
INSERT INTO app_user (full_name, phone, role, password_hash, hourly_wage, is_active, created_at)
SELECT u.full_name, u.phone, u.role::user_role,
       '$2b$10$RmVREM8jjLBtrL3MQFXAxeXFq6ZrgWMC1asKc/ZIVjaAgXlX5j3He',   -- PIN 1234
       u.wage, u.active, pg_temp.demo_at(DATE '2026-04-01', TIME '10:00')
FROM (VALUES
    ('Dharmendra Patidar', '9000000020', 'owner',    NULL, true),
    ('Sunita Verma',       '9000000021', 'staff',    NULL, true),
    ('Rakesh Malviya',     '9000000022', 'staff',    NULL, true),
    ('Mahesh Patidar',     '9000000023', 'partner',  NULL, true),
    ('Anil Joshi',         '9000000024', 'staff',    NULL, false),   -- left in September
    ('Bhagirath Yadav',    '9000000030', 'operator', 150,  true),
    ('Lakhan Chouhan',     '9000000031', 'operator', 150,  true),
    ('Sanjay Solanki',     '9000000032', 'operator', 140,  true),
    ('Dilip Parmar',       '9000000033', 'operator', 140,  true),
    ('Kailash Dangi',      '9000000034', 'operator', 140,  true),
    ('Mukesh Gurjar',      '9000000035', 'operator', 130,  true),
    ('Raju Sisodiya',      '9000000036', 'operator', 130,  true),
    ('Vikram Rathore',     '9000000037', 'operator', 130,  true),
    ('Prem Singh Thakur',  '9000000038', 'operator', 180,  true),
    ('Harish Mukati',      '9000000039', 'operator', 180,  true)
) AS u(full_name, phone, role, wage, active);

-- The partner Mahesh lends his tractor through us; it waits for the office to approve it (migration 0010).
INSERT INTO partner (user_id, village_id, upi_id)
SELECT pg_temp.demo_user('9000000023'), v.id, 'mahesh.patidar@upi' FROM village v WHERE v.name = 'Rau';

INSERT INTO partner_equipment (partner_id, machine_type_id, make_model, quantity, purchase_year, registration_no,
                               condition, engine_hours, last_service_on, last_service_engine_hours, notes)
SELECT pg_temp.demo_user('9000000023'), mt.id, 'Mahindra 575 DI', 1, 2021, 'MP09 AB 4521',
       'good', 2150.0, pg_temp.demo_today() - 20, 2010.0, 'Comes with a trolley hitch'
FROM machine_type mt WHERE mt.code = 'tractor';

-- ---------- Farmers ----------
-- The demo script's farmers first, by name and field.
INSERT INTO farmer (full_name, phone, village_id, preferred_language, created_at)
SELECT f.full_name, f.phone, v.id, 'hi', pg_temp.demo_at(DATE '2026-05-10', TIME '11:00')
FROM (VALUES
    ('Ramesh Patel',     '7000000001', 'Rau'),      -- scene 2: the missed call
    ('Kamla Bai Yadav',  '7000000002', 'Sanwer'),   -- scene 5: SPR-07, three days late
    ('Mohan Lal Patidar','7000000003', 'Hatod')     -- scene 4: stuck in the black soil
) AS f(full_name, phone, village)
JOIN village v ON v.name = f.village;

INSERT INTO field (farmer_id, village_id, label, area_acres, entered_area, entered_unit, created_at)
SELECT f.id, f.village_id, x.label, round(x.entered * d.acres_per_bigha, 2), x.entered, 'bigha', f.created_at
FROM (VALUES ('7000000001', 'Near the well', 8), ('7000000003', 'Black soil field', 18)) AS x(phone, label, entered)
JOIN farmer f ON f.phone = x.phone
JOIN village v ON v.id = f.village_id
JOIN district d ON d.id = v.district_id;

INSERT INTO field (farmer_id, village_id, label, area_acres, entered_area, entered_unit, created_at)
SELECT f.id, f.village_id, 'Behind the temple', 3.00, 3.00, 'acre', f.created_at
FROM farmer f WHERE f.phone = '7000000002';

-- Then 1,197 more, with common Malwa names, spread over the villages.
WITH name_part AS (
    SELECT ARRAY['Ramesh', 'Suresh', 'Mahesh', 'Dinesh', 'Rajesh', 'Mukesh', 'Kamal', 'Gopal', 'Shankar',
                 'Bhagwan', 'Prakash', 'Rajendra', 'Santosh', 'Vinod', 'Kailash', 'Jagdish', 'Om Prakash',
                 'Raghunath', 'Bherulal', 'Mangilal', 'Kanhaiyalal', 'Narayan', 'Govind', 'Hukum Singh',
                 'Lakhan', 'Devendra', 'Manohar', 'Ramprasad', 'Shivnarayan', 'Babulal'] AS male,
           ARRAY['Kamla', 'Sita', 'Geeta', 'Shanti', 'Laxmi', 'Radha', 'Savitri', 'Pushpa', 'Kanta',
                 'Sunita'] AS female,
           ARRAY['Patel', 'Patidar', 'Yadav', 'Chouhan', 'Thakur', 'Verma', 'Malviya', 'Sharma', 'Choudhary',
                 'Solanki', 'Rathore', 'Parmar', 'Mukati', 'Gurjar', 'Sisodiya', 'Dangi', 'Kushwah', 'Panwar',
                 'Jat', 'Meena'] AS surname
),
pick AS MATERIALIZED (
    SELECT g, random() AS r_gender, random() AS r_first, random() AS r_last,
           random() AS r_village, random() AS r_language, random() AS r_joined
    FROM generate_series(4, 1200) AS g
)
INSERT INTO farmer (full_name, phone, village_id, preferred_language, created_at)
SELECT CASE WHEN p.r_gender < 0.12
            THEN n.female[1 + floor(p.r_first * array_length(n.female, 1))::int] || ' Bai '
            ELSE n.male[1 + floor(p.r_first * array_length(n.male, 1))::int] || ' '
       END || n.surname[1 + floor(p.r_last * array_length(n.surname, 1))::int],
       '70000' || lpad(p.g::text, 5, '0'),
       v.ids[1 + floor(p.r_village * array_length(v.ids, 1))::int],
       CASE WHEN p.r_language < 0.08 THEN 'en' ELSE 'hi' END::language_code,
       pg_temp.demo_at(DATE '2026-04-01' + floor(p.r_joined * 80)::int, TIME '11:00')
FROM pick p
CROSS JOIN name_part n
CROSS JOIN (SELECT array_agg(id ORDER BY id) AS ids FROM village) v
ORDER BY p.g;

-- One to three fields each; about a third were given in bigha and saved in acres.
WITH label AS (
    SELECT ARRAY['Near the well', 'Near the canal', 'Behind the temple', 'Roadside', 'By the river',
                 'Big field', 'Black soil field', 'Near the school'] AS names
),
plan AS MATERIALIZED (
    SELECT f.id AS farmer_id, f.village_id, f.created_at, k, random() AS r_unit, random() AS r_size
    FROM farmer f
    CROSS JOIN generate_series(1, 3) AS k
    WHERE f.phone > '7000000003' AND k <= 1 + f.id % 3
)
INSERT INTO field (farmer_id, village_id, label, area_acres, entered_area, entered_unit, created_at)
SELECT p.farmer_id, p.village_id,
       l.names[1 + (p.farmer_id + p.k * 3) % 8],   -- steps of 3 in 8 labels never repeat for one farmer
       CASE WHEN p.r_unit < 0.35
            THEN round((2 + floor(p.r_size * 40))::numeric * d.acres_per_bigha, 2)
            ELSE round((0.5 + p.r_size ^ 2 * 11.5)::numeric, 1) END,
       CASE WHEN p.r_unit < 0.35
            THEN (2 + floor(p.r_size * 40))::numeric
            ELSE round((0.5 + p.r_size ^ 2 * 11.5)::numeric, 1) END,
       CASE WHEN p.r_unit < 0.35 THEN 'bigha' ELSE 'acre' END::area_unit,
       p.created_at
FROM plan p
CROSS JOIN label l
JOIN village v ON v.id = p.village_id
JOIN district d ON d.id = v.district_id
ORDER BY p.farmer_id, p.k;

-- Ten farmer groups; about 40% of their village joins. The first member leads.
INSERT INTO farmer_group (name, village_id)
SELECT 'Kisan Samooh ' || v.name, v.id FROM village v ORDER BY v.id LIMIT 10;

UPDATE farmer f SET farmer_group_id = g.id
FROM farmer_group g
WHERE g.village_id = f.village_id AND f.phone > '7000000003' AND random() < 0.4;

UPDATE farmer_group g
SET leader_farmer_id = (SELECT min(f.id) FROM farmer f WHERE f.farmer_group_id = g.id);

-- ASSUMPTION: the first two groups agreed lower rates for the season.
INSERT INTO rate_card (rental_service_id, farmer_group_id, rate, valid_from)
SELECT rs.id, g.id, r.rate, DATE '2026-06-01'
FROM (SELECT id FROM farmer_group ORDER BY id LIMIT 2) AS g
CROSS JOIN (VALUES ('tractor_rotavator', 950.00), ('seed_drill', 850.00)) AS r(service_code, rate)
JOIN rental_service rs ON rs.code = r.service_code;

-- Farmers numbered 1..1200 with their first field, to pick from below.
CREATE TEMP TABLE demo_farmer ON COMMIT DROP AS
SELECT row_number() OVER (ORDER BY f.id) AS n, f.id AS farmer_id,
       (SELECT min(fl.id) FROM field fl WHERE fl.farmer_id = f.id) AS field_id
FROM farmer f;

-- ---------- Fleet details ----------
-- ASSUMPTION: makes, dates and prices.
UPDATE machine m
SET make_model = x.make_model, purchased_on = x.purchased_on, purchase_cost = x.cost
FROM machine_type mt,
     (VALUES ('tractor',           '50 HP 2WD tractor',          DATE '2022-03-15',  780000.00),
             ('rotavator',         '6 ft rotavator, 42 blades',  DATE '2022-03-15',  115000.00),
             ('seed_drill',        '9-tyne seed-cum-fertiliser drill', DATE '2023-05-20', 65000.00),
             ('combine_harvester', '14 ft self-propelled combine', DATE '2024-09-10', 2800000.00),
             ('straw_reaper',      'Tractor-mounted straw reaper', DATE '2025-09-01', 340000.00)
     ) AS x(type_code, make_model, purchased_on, cost)
WHERE mt.id = m.machine_type_id AND mt.code = x.type_code;

-- =====================================================================
-- Today. Inserted before last season, so the lowest booking id is a queued
-- booking with no job card (see the note at the top).
-- =====================================================================
CREATE TEMP TABLE demo_open ON COMMIT DROP AS
-- Scene 3: twenty farmers queue for a tractor and rotavator after the rain.
SELECT i AS seq, 100 + i * 37 AS farmer_n, 'tractor_rotavator' AS service_code, 'queued' AS status,
       pg_temp.demo_today() + 1 + i % 3 AS preferred_date,
       pg_temp.demo_at(pg_temp.demo_today() - 2, TIME '06:00') + i * interval '47 minutes 1 second' AS queued_at,
       NULL::text AS machine_code, NULL::text AS implement_code, NULL::text AS operator_phone,
       NULL::time AS start_time, 0 AS travel_minutes, 3.0 AS hours
FROM generate_series(1, 20) AS i
UNION ALL
-- Scene 6: three farmers wait for a harvester while CH-01 and CH-02 are overdue.
SELECT 20 + i, 850 + i * 50, 'combine_harvester', 'queued', pg_temp.demo_today() + 2,
       pg_temp.demo_at(pg_temp.demo_today() - 3, TIME '09:00') + i * interval '2 hours 1 second',
       NULL, NULL, NULL, NULL, 0, NULL
FROM generate_series(1, 3) AS i
UNION ALL
SELECT 23 + i, 1000 + i * 50, 'seed_drill', 'queued', pg_temp.demo_today() + 3,
       pg_temp.demo_at(pg_temp.demo_today() - 1, TIME '10:00') + i * interval '3 hours 1 second',
       NULL, NULL, NULL, NULL, 0, NULL
FROM generate_series(1, 2) AS i
UNION ALL
-- Tomorrow's schedule. Scene 3 tries to give TR-01 to a second farmer at 08:00.
SELECT 25 + x.i, 59 + x.i, x.service_code, 'scheduled', pg_temp.demo_today() + 1,
       pg_temp.demo_at(pg_temp.demo_today() - 4, TIME '08:00') + x.i * interval '1 hour 1 second',
       x.machine_code, x.implement_code, x.operator_phone, x.start_time, x.travel, x.hours
FROM (VALUES
    (1, 'tractor_rotavator', 'TR-01', 'RV-01', '9000000030', TIME '06:00', 30, 2.5),
    (2, 'tractor_rotavator', 'TR-04', 'RV-04', '9000000033', TIME '07:00', 30, 3.0),
    (3, 'seed_drill',        'TR-07', 'SD-03', '9000000036', TIME '06:30', 30, NULL),
    (4, 'tractor_rotavator', 'TR-08', 'RV-08', '9000000037', TIME '06:00', 30, 3.0)
) AS x(i, service_code, machine_code, implement_code, operator_phone, start_time, travel, hours)
UNION ALL
-- Scene 4: TR-02 is in Mohan Lal's black soil field now, meter started at 1200.0.
SELECT 30, (SELECT n FROM demo_farmer df JOIN farmer f ON f.id = df.farmer_id WHERE f.phone = '7000000003'),
       'tractor_rotavator', 'in_progress', pg_temp.demo_today(),
       pg_temp.demo_at(pg_temp.demo_today() - 3, TIME '07:30'),
       'TR-02', 'RV-02', '9000000031', TIME '06:00', 30, 5.0;

INSERT INTO booking_request (channel, caller_phone, farmer_id, rental_service_id, received_at, status,
                             handled_by, handled_at)
SELECT CASE WHEN o.seq % 3 = 0 THEN 'missed_call' ELSE 'call' END::request_channel, f.phone, f.id, rs.id,
       o.queued_at, 'booked', pg_temp.demo_user('9000000021'), o.queued_at + interval '35 minutes'
FROM demo_open o
JOIN demo_farmer df ON df.n = o.farmer_n
JOIN farmer f ON f.id = df.farmer_id
JOIN rental_service rs ON rs.code = o.service_code
ORDER BY o.seq;

INSERT INTO booking (booking_request_id, farmer_id, field_id, rental_service_id, season_id, crop,
                     preferred_date, queued_at, queue_priority, queue_override_reason, queue_override_by,
                     quoted_rate, estimated_quantity, status, created_by, created_at)
SELECT br.id, df.farmer_id, df.field_id, rs.id, pg_temp.demo_season(o.preferred_date), 'wheat',
       o.preferred_date, o.queued_at,
       CASE WHEN o.seq = 14 THEN 3 ELSE 0 END,
       CASE WHEN o.seq = 14 THEN 'Seed already soaked; sowing window closes in two days' END,
       CASE WHEN o.seq = 14 THEN pg_temp.demo_user('9000000021') END,
       pg_temp.demo_rate(o.service_code, df.farmer_id, o.preferred_date),
       coalesce(o.hours, least(fl.area_acres, 5.00)),
       o.status::booking_status, pg_temp.demo_user('9000000021'), o.queued_at + interval '40 minutes'
FROM demo_open o
JOIN demo_farmer df ON df.n = o.farmer_n
JOIN field fl ON fl.id = df.field_id
JOIN rental_service rs ON rs.code = o.service_code
JOIN booking_request br ON br.received_at = o.queued_at AND br.farmer_id = df.farmer_id
ORDER BY o.seq;

-- Calendar blocks for tomorrow's jobs and today's: tractor, implement and operator.
-- A block starts at departure; the drive is inside it (migration 0003).
CREATE TEMP TABLE demo_open_block ON COMMIT DROP AS
SELECT b.id AS booking_id, o.machine_code, o.implement_code, o.operator_phone, o.travel_minutes,
       pg_temp.demo_at(o.preferred_date, o.start_time) AS starts_at,
       pg_temp.demo_at(o.preferred_date, o.start_time)
         + o.travel_minutes * interval '1 minute'
         + coalesce(o.hours, least(fl.area_acres, 5.00) * rs.engine_hours_per_acre) * interval '1 hour' AS ends_at
FROM demo_open o
JOIN booking b ON b.queued_at = o.queued_at
JOIN field fl ON fl.id = b.field_id
JOIN rental_service rs ON rs.id = b.rental_service_id
WHERE o.machine_code IS NOT NULL;

INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at, travel_minutes)
SELECT m.id, 'job', ob.booking_id, ob.starts_at, ob.ends_at, ob.travel_minutes
FROM demo_open_block ob
CROSS JOIN LATERAL (VALUES (ob.machine_code), (ob.implement_code)) AS used(code)
JOIN machine m ON m.code = used.code;

INSERT INTO operator_schedule (operator_id, kind, booking_id, starts_at, ends_at)
SELECT pg_temp.demo_user(ob.operator_phone), 'job', ob.booking_id, ob.starts_at, ob.ends_at
FROM demo_open_block ob;

-- The operator started the meter at 1200.0; the demo enters the rest on the phone.
INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, hour_meter_start)
SELECT ob.booking_id, m.id, pg_temp.demo_user(ob.operator_phone),
       ob.starts_at + ob.travel_minutes * interval '1 minute', 1200.0
FROM demo_open_block ob
JOIN booking b ON b.id = ob.booking_id AND b.status = 'in_progress'
JOIN machine m ON m.code = ob.machine_code;

-- Operator Kailash (TR-05) is home sowing his own field.
INSERT INTO operator_schedule (operator_id, kind, starts_at, ends_at, note)
SELECT pg_temp.demo_user('9000000034'), 'leave',
       pg_temp.demo_at(pg_temp.demo_today(), TIME '00:00'),
       pg_temp.demo_at(pg_temp.demo_today() + 3, TIME '00:00'), 'Sowing his own field';

INSERT INTO audit_log (actor_id, action, entity, entity_id, details, at)
SELECT b.queue_override_by, 'booking.queue_override', 'booking', b.id,
       jsonb_build_object('queue_priority', b.queue_priority, 'reason', b.queue_override_reason),
       b.created_at
FROM booking b WHERE b.queue_priority > 0;

-- =====================================================================
-- Last season: sowing from 2 July, soybean harvest in October with straw reaper
-- follow-ups, and wheat sowing from 10 November to 15 December.
-- =====================================================================
CREATE TEMP TABLE demo_job ON COMMIT DROP AS
WITH slot AS MATERIALIZED (
    -- Each tractor works on about half the days; TR-01 to TR-05 can also pull a seed drill.
    SELECT d::date AS day, t AS unit,
           CASE WHEN t <= 5 AND random() < 0.4 THEN 'seed_drill' ELSE 'tractor_rotavator' END AS service_code,
           random() AS r_farmer, random() AS r_size, random() AS r_travel, random() AS r_stuck,
           random() AS r_outcome, random() AS r_channel, random() AS r_lead
    FROM generate_series(DATE '2026-07-02', DATE '2026-12-15', interval '1 day') AS d
    CROSS JOIN generate_series(1, 8) AS t
    WHERE (d < DATE '2026-08-01' OR d >= DATE '2026-11-10') AND random() < 0.55
    UNION ALL
    SELECT d::date, h, 'combine_harvester',
           random(), random(), random(), random(), random(), random(), random()
    FROM generate_series(DATE '2026-10-01', DATE '2026-10-15', interval '1 day') AS d
    CROSS JOIN generate_series(1, 2) AS h
    WHERE random() < 0.75
),
sized AS (
    SELECT s.*, df.farmer_id, df.field_id, rs.billing_unit,
           CASE WHEN rs.billing_unit = 'acre' THEN least(fl.area_acres, 5.00) END AS acres,
           CASE WHEN rs.billing_unit = 'acre'
                THEN greatest(round(least(fl.area_acres, 5.00) * rs.engine_hours_per_acre, 1), 1.0)
                ELSE round((2 + s.r_size * 2.5)::numeric, 1) END AS meter_hours
    FROM slot s
    JOIN demo_farmer df ON df.n = 1 + floor(s.r_farmer * (SELECT count(*) FROM demo_farmer))::int
    JOIN field fl ON fl.id = df.field_id
    JOIN rental_service rs ON rs.code = s.service_code
)
SELECT row_number() OVER (ORDER BY day, service_code, unit) AS job_no,
       day, unit, service_code, farmer_id, field_id, acres, meter_hours,
       CASE WHEN service_code = 'combine_harvester' THEN 'CH-' ELSE 'TR-' END || lpad(unit::text, 2, '0') AS machine_code,
       CASE service_code WHEN 'tractor_rotavator' THEN 'RV-' || lpad(unit::text, 2, '0')
                         WHEN 'seed_drill'        THEN 'SD-' || lpad(unit::text, 2, '0') END AS implement_code,
       '90000000' || CASE WHEN service_code = 'combine_harvester' THEN 37 + unit ELSE 29 + unit END AS operator_phone,
       -- Drives of 15, 30 or 45 minutes are whole quarters of an hour, so a block's work
       -- hours equal the hours worked exactly and leave nothing planned.
       (15 + floor(r_travel * 3) * 15)::smallint AS travel_minutes,
       CASE WHEN r_stuck < 0.06 AND meter_hours >= 2 THEN 60
            WHEN r_stuck < 0.10 AND meter_hours >= 1.5 THEN 30 ELSE 0 END::smallint AS downtime_minutes,
       CASE WHEN r_outcome >= 0.98 THEN 'cancelled'
            WHEN r_outcome >= 0.96 THEN 'disputed'
            WHEN day >= DATE '2026-12-12' AND r_outcome < 0.3 THEN 'awaiting'   -- farmer has not confirmed yet
            ELSE 'confirmed' END AS outcome,
       r_outcome, r_channel, 1 + floor(r_lead * 4)::int AS lead_days,
       NULL::bigint AS parent_job_no,
       NULL::timestamptz AS queued_at, NULL::timestamptz AS block_start, NULL::timestamptz AS started_at,
       NULL::timestamptz AS ended_at, NULL::timestamptz AS block_end,
       NULL::numeric AS hour_meter_end, NULL::bigint AS booking_id
FROM sized;

-- After most harvests the straw reaper offer is taken up: the next day, on TR-07 or TR-08.
INSERT INTO demo_job (job_no, day, unit, service_code, farmer_id, field_id, acres, meter_hours, machine_code,
                      implement_code, operator_phone, travel_minutes, downtime_minutes, outcome, r_outcome,
                      r_channel, lead_days, parent_job_no)
SELECT (SELECT max(job_no) FROM demo_job) + row_number() OVER (ORDER BY h.job_no),
       h.day + 1, 6 + h.unit, 'straw_reaper', h.farmer_id, h.field_id, h.acres, greatest(round(h.acres, 1), 1.0),
       'TR-' || lpad((6 + h.unit)::text, 2, '0'), 'SR-' || lpad(h.unit::text, 2, '0'),
       '90000000' || (35 + h.unit), 25, 0, 'confirmed', h.r_outcome, h.r_channel, 1, h.job_no
FROM demo_job h
WHERE h.service_code = 'combine_harvester' AND h.outcome = 'confirmed' AND h.r_outcome < 0.6;

-- Times: depart at about 06:00, drive, then work. A block is exactly the drive plus the
-- metered work: migration 0004 counts a block's work hours minus the hours worked, so
-- any extra minutes would stay booked against the machine's service.
UPDATE demo_job SET
    queued_at   = pg_temp.demo_at(day - lead_days, TIME '07:00') + job_no * interval '53 seconds',
    block_start = pg_temp.demo_at(day, TIME '06:00') + unit * interval '7 minutes',
    started_at  = pg_temp.demo_at(day, TIME '06:00') + unit * interval '7 minutes'
                  + travel_minutes * interval '1 minute',
    ended_at    = pg_temp.demo_at(day, TIME '06:00') + unit * interval '7 minutes'
                  + travel_minutes * interval '1 minute' + meter_hours * interval '1 hour',
    block_end   = pg_temp.demo_at(day, TIME '06:00') + unit * interval '7 minutes'
                  + travel_minutes * interval '1 minute' + meter_hours * interval '1 hour';

-- Meter readings run up to each engine's meter today (TR 1200, CH 900), so the
-- history and the reference seed tell the same story.
UPDATE demo_job j SET hour_meter_end = r.end_reading
FROM (
    SELECT jb.job_no,
           m.engine_hours - coalesce(sum(jb.meter_hours) OVER (
               PARTITION BY jb.machine_code ORDER BY jb.started_at
               ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING), 0) AS end_reading
    FROM demo_job jb
    JOIN machine m ON m.code = jb.machine_code
    WHERE jb.outcome <> 'cancelled'
) AS r
WHERE r.job_no = j.job_no;

-- Requests: how each farmer asked. Straw reaper bookings come from the follow-up offer.
INSERT INTO booking_request (channel, caller_phone, farmer_id, farmer_group_id, rental_service_id,
                             voice_note_path, received_at, status, handled_by, handled_at)
SELECT c.channel, f.phone, f.id, CASE WHEN c.channel = 'group' THEN f.farmer_group_id END, rs.id,
       CASE WHEN c.channel = 'whatsapp_voice' THEN format('uploads/voice/request-%s.ogg', j.job_no) END,
       j.queued_at, 'booked', pg_temp.demo_user(CASE WHEN j.job_no % 2 = 0 THEN '9000000021' ELSE '9000000022' END),
       j.queued_at + interval '40 minutes'
FROM demo_job j
JOIN farmer f ON f.id = j.farmer_id
JOIN rental_service rs ON rs.code = j.service_code
CROSS JOIN LATERAL (
    SELECT CASE WHEN j.r_channel < 0.40 THEN 'call'
                WHEN j.r_channel < 0.70 THEN 'missed_call'
                WHEN j.r_channel < 0.80 THEN 'whatsapp_voice'
                WHEN j.r_channel < 0.95 OR f.farmer_group_id IS NULL THEN 'walk_in'
                ELSE 'group' END::request_channel AS channel
) AS c
WHERE j.parent_job_no IS NULL
ORDER BY j.job_no;

INSERT INTO booking (booking_request_id, farmer_id, field_id, rental_service_id, season_id, crop,
                     preferred_date, queued_at, quoted_rate, estimated_quantity, status, cancel_reason,
                     created_by, created_at)
SELECT br.id, j.farmer_id, j.field_id, rs.id, pg_temp.demo_season(j.day),
       CASE WHEN j.day < DATE '2026-11-01' THEN 'soybean' ELSE 'wheat' END::crop,
       j.day, j.queued_at, pg_temp.demo_rate(j.service_code, j.farmer_id, j.day),
       coalesce(j.acres, j.meter_hours),
       CASE WHEN j.outcome = 'cancelled' THEN 'cancelled' ELSE 'completed' END::booking_status,
       CASE WHEN j.outcome = 'cancelled' THEN 'Heavy rain; the field was too wet' END,
       br.handled_by, br.handled_at
FROM demo_job j
JOIN rental_service rs ON rs.code = j.service_code
JOIN booking_request br ON br.received_at = j.queued_at AND br.farmer_id = j.farmer_id
WHERE j.parent_job_no IS NULL
ORDER BY j.job_no;

UPDATE demo_job j SET booking_id = b.id
FROM booking b WHERE b.queued_at = j.queued_at AND b.farmer_id = j.farmer_id;

INSERT INTO booking_request (channel, caller_phone, farmer_id, rental_service_id, parent_booking_id,
                             received_at, status, handled_by, handled_at)
SELECT 'system_followup', f.phone, f.id, rs.id, parent.booking_id, j.queued_at, 'booked',
       pg_temp.demo_user('9000000022'), j.queued_at + interval '20 minutes'
FROM demo_job j
JOIN demo_job parent ON parent.job_no = j.parent_job_no
JOIN farmer f ON f.id = j.farmer_id
JOIN rental_service rs ON rs.code = j.service_code
ORDER BY j.job_no;

INSERT INTO booking (booking_request_id, farmer_id, field_id, rental_service_id, season_id, crop,
                     preferred_date, queued_at, quoted_rate, estimated_quantity, status, created_by, created_at)
SELECT br.id, j.farmer_id, j.field_id, rs.id, pg_temp.demo_season(j.day), 'soybean', j.day, j.queued_at,
       pg_temp.demo_rate(j.service_code, j.farmer_id, j.day), j.acres, 'completed', br.handled_by, br.handled_at
FROM demo_job j
JOIN rental_service rs ON rs.code = j.service_code
JOIN booking_request br ON br.received_at = j.queued_at AND br.farmer_id = j.farmer_id
WHERE j.parent_job_no IS NOT NULL
ORDER BY j.job_no;

UPDATE demo_job j SET booking_id = b.id
FROM booking b WHERE b.queued_at = j.queued_at AND b.farmer_id = j.farmer_id AND j.booking_id IS NULL;

-- Each job card adds its hours to the machine's meter (migration 0004). Wind each
-- meter back by the hours its history adds, so the cards bring it back to the
-- reference reading instead of past it.
UPDATE machine m
SET engine_hours = m.engine_hours - h.hours
FROM (SELECT machine_code, sum(meter_hours) AS hours
      FROM demo_job WHERE outcome <> 'cancelled' GROUP BY machine_code) AS h
WHERE h.machine_code = m.code;

-- Job cards before calendar blocks: hours already worked on a booking no longer
-- count against the machine's service budget.
INSERT INTO job_card (booking_id, machine_id, operator_id, started_at, ended_at, hour_meter_start, hour_meter_end,
                      downtime_minutes, downtime_reason, area_covered_acres, finished_field_photo_path,
                      farmer_confirmed_at, farmer_dispute_note, farmer_disputed_at)
SELECT j.booking_id, m.id, pg_temp.demo_user(j.operator_phone), j.started_at, j.ended_at,
       j.hour_meter_end - j.meter_hours, j.hour_meter_end,
       j.downtime_minutes, CASE WHEN j.downtime_minutes > 0 THEN 'Stuck in wet black soil' END,
       coalesce(j.acres, least(fl.area_acres, j.meter_hours)),
       format('uploads/job-cards/%s.jpg', j.booking_id),
       CASE WHEN j.outcome = 'confirmed' THEN j.ended_at + interval '10 minutes' END,
       CASE WHEN j.outcome = 'disputed' THEN 'Farmer says one corner of the field was left' END,
       CASE WHEN j.outcome = 'disputed' THEN j.ended_at END
FROM demo_job j
JOIN machine m ON m.code = j.machine_code
JOIN field fl ON fl.id = j.field_id
WHERE j.outcome <> 'cancelled'
ORDER BY j.started_at;

-- Calendar blocks for tractor jobs (see the note at the top about CH-01 and CH-02).
INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at, travel_minutes)
SELECT m.id, 'job', j.booking_id, j.block_start, j.block_end, j.travel_minutes
FROM demo_job j
CROSS JOIN LATERAL (VALUES (j.machine_code), (j.implement_code)) AS used(code)
JOIN machine m ON m.code = used.code
WHERE j.outcome <> 'cancelled' AND j.machine_code LIKE 'TR-%'
ORDER BY j.started_at;

INSERT INTO operator_schedule (operator_id, kind, booking_id, starts_at, ends_at)
SELECT pg_temp.demo_user(j.operator_phone), 'job', j.booking_id, j.block_start, j.block_end
FROM demo_job j
WHERE j.outcome <> 'cancelled' AND j.machine_code LIKE 'TR-%'
ORDER BY j.started_at;

-- Diesel after every job, about 4 litres an hour. ASSUMPTION: ₹94.50 a litre.
-- TR-06 burns more in December, for the diesel check to find.
INSERT INTO fuel_log (machine_id, job_card_id, litres, amount, engine_hours_at_fill, filled_at, filled_by)
SELECT jc.machine_id, jc.id, l.litres, round(l.litres * 94.50, 2), jc.hour_meter_end,
       jc.ended_at + interval '20 minutes', jc.operator_id
FROM job_card jc
JOIN machine m ON m.id = jc.machine_id
CROSS JOIN LATERAL (
    SELECT round(((jc.hour_meter_end - jc.hour_meter_start)
                  * (CASE WHEN m.code = 'TR-06' AND jc.started_at >= DATE '2026-12-01' THEN 6.4 ELSE 4.0 END
                     + random() * 0.6))::numeric, 1) AS litres
) AS l
WHERE jc.hour_meter_end IS NOT NULL
ORDER BY jc.started_at;

-- ---------- Tools: whitefly in August, pumps for the wheat in November ----------
-- Late returns pay ₹300 a day and damage from the ₹1,000 deposit; any shortfall goes to the khata.
WITH plan AS MATERIALIZED (
    SELECT t.id AS tool_id, t.code, k,
           pg_temp.demo_at(DATE '2026-08-03' + k * 10, TIME '08:00') AS checked_out_at,
           random() AS r_farmer, random() AS r_days, random() AS r_late, random() AS r_damage
    FROM tool t CROSS JOIN generate_series(0, 2) AS k
    WHERE t.kind = 'battery_sprayer' AND t.code <> 'SPR-01'   -- the checks update every SPR-01 checkout
    UNION ALL
    SELECT t.id, t.code, k, pg_temp.demo_at(DATE '2026-11-12' + k * 12, TIME '08:00'),
           random(), random(), random(), random()
    FROM tool t CROSS JOIN generate_series(0, 1) AS k
    WHERE t.kind = 'water_pump'
),
outcome AS (
    SELECT p.*, df.farmer_id,
           p.checked_out_at + (2 + floor(p.r_days * 3)) * interval '1 day' AS due_back_at,
           CASE WHEN p.r_late < 0.2 THEN 1 + floor(p.r_late * 15)::int ELSE 0 END AS late_days,
           CASE WHEN p.code = 'PMP-08' AND p.k = 1 THEN 'lost'
                WHEN p.r_damage < 0.06 THEN 'damaged'
                WHEN p.r_damage < 0.12 THEN 'worn' ELSE 'good' END AS condition_in
    FROM plan p
    JOIN demo_farmer df ON df.n = 1 + floor(p.r_farmer * (SELECT count(*) FROM demo_farmer))::int
),
charged AS (
    SELECT o.*,
           CASE o.condition_in WHEN 'lost' THEN 4500 WHEN 'damaged' THEN 400 WHEN 'worn' THEN 150 ELSE 0 END AS damage_charge,
           CASE o.condition_in WHEN 'lost'    THEN 'Pump not returned; charged at cost'
                               WHEN 'damaged' THEN 'Cracked tank'
                               WHEN 'worn'    THEN 'Nozzle replaced' END AS damage_note,
           CASE WHEN o.late_days > 0
                THEN o.due_back_at + o.late_days * interval '1 day' - interval '2 hours'
                ELSE o.due_back_at - interval '3 hours' END AS returned_at
    FROM outcome o
)
INSERT INTO tool_checkout (tool_id, farmer_id, checked_out_at, due_back_at, daily_rate, deposit_amount,
                           condition_out, checked_out_by, returned_at, condition_in, damage_note, damage_charge,
                           deposit_refunded, checked_in_by, deposit_method, refund_method)
SELECT c.tool_id, c.farmer_id, c.checked_out_at, c.due_back_at,
       pg_temp.demo_rate('small_tools', c.farmer_id, c.checked_out_at::date), 1000, 'good',
       pg_temp.demo_user('9000000022'), c.returned_at, c.condition_in::tool_condition, c.damage_note,
       c.damage_charge, greatest(1000 - c.late_days * 300 - c.damage_charge, 0), pg_temp.demo_user('9000000022'),
       'cash', CASE WHEN 1000 - c.late_days * 300 - c.damage_charge > 0 THEN 'cash'::payment_method END
FROM charged c
ORDER BY c.checked_out_at, c.tool_id;

UPDATE tool SET condition = 'worn' WHERE code IN ('SPR-24', 'PMP-05');
UPDATE tool SET condition = 'lost', is_active = false WHERE code = 'PMP-08';

-- =====================================================================
-- Money: bills from confirmed job cards and returned tools, then payments
-- =====================================================================
-- One bill per farmer per season: Kharif bills on 20 October, Rabi bills on 16 December.
CREATE TEMP TABLE demo_bill_line ON COMMIT DROP AS
SELECT b.farmer_id,
       CASE WHEN b.preferred_date < DATE '2026-11-01' THEN DATE '2026-10-20' ELSE DATE '2026-12-16' END AS issued_on,
       jcb.job_card_id, NULL::bigint AS tool_checkout_id,
       format('%s, %s, %s', rs.name, fl.label, to_char(b.preferred_date, 'DD Mon')) AS description,
       jcb.billable_quantity AS quantity, jcb.billing_unit::text::line_unit AS unit, jcb.quoted_rate AS rate,
       b.preferred_date AS happened_on
FROM job_card_billable jcb
JOIN booking b ON b.id = jcb.booking_id
JOIN rental_service rs ON rs.id = b.rental_service_id
JOIN field fl ON fl.id = b.field_id
WHERE b.status = 'completed'
UNION ALL
SELECT tc.farmer_id,
       CASE WHEN tc.returned_at < DATE '2026-11-01' THEN DATE '2026-10-20' ELSE DATE '2026-12-16' END,
       NULL, tc.id,
       format('%s hire from %s', t.code, to_char(tc.checked_out_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon')),
       ceil(extract(epoch FROM tc.due_back_at - tc.checked_out_at) / 86400)::numeric, 'day', tc.daily_rate,
       tc.checked_out_at::date
FROM tool_checkout tc
JOIN tool t ON t.id = tc.tool_id
WHERE tc.returned_at IS NOT NULL
UNION ALL
SELECT s.farmer_id,
       CASE WHEN s.returned_at < DATE '2026-11-01' THEN DATE '2026-10-20' ELSE DATE '2026-12-16' END,
       NULL, s.tool_checkout_id, 'Late days and damage beyond the deposit', 1, 'item', s.shortfall_to_khata,
       s.returned_at::date
FROM tool_checkout_settlement s
WHERE s.returned_at IS NOT NULL AND s.shortfall_to_khata > 0;

INSERT INTO invoice (invoice_no, farmer_id, issued_on, due_on, created_by, created_at)
SELECT format('DAR/2026-27/%s', lpad(row_number() OVER (ORDER BY x.issued_on, x.farmer_id)::text, 6, '0')),
       x.farmer_id, x.issued_on, x.issued_on + 30, pg_temp.demo_user('9000000021'),
       pg_temp.demo_at(x.issued_on, TIME '11:00')
FROM (SELECT DISTINCT farmer_id, issued_on FROM demo_bill_line) AS x
ORDER BY x.issued_on, x.farmer_id;

INSERT INTO invoice_line (invoice_id, job_card_id, tool_checkout_id, description, quantity, unit, rate)
SELECT i.id, l.job_card_id, l.tool_checkout_id, l.description, l.quantity, l.unit, l.rate
FROM demo_bill_line l
JOIN invoice i ON i.farmer_id = l.farmer_id AND i.issued_on = l.issued_on
ORDER BY i.id, l.happened_on;

-- A bill entered twice and voided, with the reason.
WITH first_bill AS (SELECT * FROM invoice ORDER BY id LIMIT 1),
duplicate AS (
    INSERT INTO invoice (invoice_no, farmer_id, issued_on, due_on, is_void, void_reason, created_by, created_at)
    SELECT format('DAR/2026-27/%s', lpad(((SELECT count(*) FROM invoice) + 1)::text, 6, '0')),
           farmer_id, issued_on, due_on, true, format('Entered twice; the bill is %s', invoice_no),
           created_by, created_at + interval '5 minutes'
    FROM first_bill
    RETURNING id, created_by, created_at, void_reason
),
copied AS (
    INSERT INTO invoice_line (invoice_id, description, quantity, unit, rate)
    SELECT d.id, il.description, il.quantity, il.unit, il.rate
    FROM duplicate d
    JOIN invoice_line il ON il.invoice_id = (SELECT id FROM first_bill)
)
INSERT INTO audit_log (actor_id, action, entity, entity_id, details, at)
SELECT created_by, 'invoice.void', 'invoice', id, jsonb_build_object('reason', void_reason),
       created_at + interval '10 minutes'
FROM duplicate;

-- After the soybean is sold most farmers clear the Kharif bill; some pay half, some nothing.
-- Few have paid the December bill yet.
WITH bill AS MATERIALIZED (
    SELECT i.farmer_id, i.issued_on, sum(il.amount) AS total,
           random() AS r_paid, random() AS r_method, random() AS r_day
    FROM invoice i
    JOIN invoice_line il ON il.invoice_id = i.id
    WHERE NOT i.is_void
    GROUP BY i.id
    ORDER BY i.id
),
paid AS (
    SELECT b.*,
           CASE WHEN b.issued_on = DATE '2026-10-20' AND b.r_paid < 0.60 THEN b.total
                WHEN b.issued_on = DATE '2026-10-20' AND b.r_paid < 0.85 THEN round(b.total / 2, 0)
                WHEN b.issued_on = DATE '2026-12-16' AND b.r_paid < 0.20 THEN b.total END AS amount,
           CASE WHEN b.r_method < 0.50 THEN 'cash' WHEN b.r_method < 0.85 THEN 'upi' ELSE 'bank_transfer' END AS method,
           CASE WHEN b.issued_on = DATE '2026-10-20' THEN b.issued_on + 5 + floor(b.r_day * 30)::int
                ELSE b.issued_on + floor(b.r_day * 3)::int END AS paid_on
    FROM bill b
)
INSERT INTO payment (farmer_id, amount, method, reference, received_at, received_by)
SELECT p.farmer_id, p.amount, p.method::payment_method,
       CASE WHEN p.method = 'upi' THEN 'UPI' || lpad(floor(p.r_method * 1e12)::bigint::text, 12, '0')
            WHEN p.method = 'bank_transfer' THEN 'NEFT' || lpad(floor(p.r_day * 1e10)::bigint::text, 10, '0') END,
       pg_temp.demo_at(p.paid_on, TIME '12:00'), pg_temp.demo_user('9000000021')
FROM paid p
WHERE p.amount > 0
ORDER BY p.paid_on, p.farmer_id;

-- Operators are paid monthly by meter hours; the first half of December is not paid yet.
INSERT INTO operator_payout (operator_id, period_start, period_end, hours, amount, paid_at)
SELECT oh.operator_id, p.period_start, p.period_end, sum(oh.meter_hours),
       round(sum(oh.meter_hours) * u.hourly_wage, 2), p.paid_at
FROM operator_hours oh
JOIN app_user u ON u.id = oh.operator_id
JOIN (VALUES
    (DATE '2026-07-01', DATE '2026-07-31', pg_temp.demo_at(DATE '2026-08-02', TIME '17:00')),
    (DATE '2026-10-01', DATE '2026-10-31', pg_temp.demo_at(DATE '2026-11-02', TIME '17:00')),
    (DATE '2026-11-01', DATE '2026-11-30', pg_temp.demo_at(DATE '2026-12-02', TIME '17:00')),
    (DATE '2026-12-01', DATE '2026-12-15', NULL)
) AS p(period_start, period_end, paid_at) ON oh.work_date BETWEEN p.period_start AND p.period_end
GROUP BY oh.operator_id, u.hourly_wage, p.period_start, p.period_end, p.paid_at
ORDER BY p.period_start, oh.operator_id;

-- ASSUMPTION: loans, EMIs, insurance, salaries and subsidies, for the owner's numbers.
INSERT INTO machine_loan (machine_id, lender, principal, emi_amount, emi_day, starts_on, ends_on)
SELECT m.id, x.lender, x.principal, x.emi, x.emi_day, x.starts_on, x.ends_on
FROM (VALUES
    ('CH-01', 'Cooperative bank, Indore', 1800000.00, 38500.00, 5,  DATE '2024-10-05', DATE '2029-09-05'),
    ('TR-01', 'Regional rural bank, Rau', 600000.00,  13200.00, 10, DATE '2022-04-10', DATE '2027-03-10')
) AS x(machine_code, lender, principal, emi, emi_day, starts_on, ends_on)
JOIN machine m ON m.code = x.machine_code;

INSERT INTO expense (machine_id, machine_loan_id, category, amount, spent_on, note, recorded_by)
SELECT l.machine_id, l.id, 'loan_emi'::expense_category, l.emi_amount, make_date(2026, month, l.emi_day),
       format('EMI for %s', to_char(make_date(2026, month, 1), 'Mon YYYY')), pg_temp.demo_user('9000000020')
FROM machine_loan l CROSS JOIN generate_series(7, 12) AS month
WHERE make_date(2026, month, l.emi_day) <= pg_temp.demo_today()
UNION ALL
SELECT m.id, NULL, 'insurance', 38000.00, DATE '2026-07-15', 'Yearly machine insurance', pg_temp.demo_user('9000000020')
FROM machine m WHERE m.code IN ('CH-01', 'CH-02')
UNION ALL
SELECT NULL, NULL, 'salary', 12000.00, make_date(2026, month, 1) + interval '1 month' - interval '1 day',
       format('Office salary, %s', to_char(make_date(2026, month, 1), 'Mon YYYY')), pg_temp.demo_user('9000000020')
FROM generate_series(7, 11) AS month
UNION ALL
SELECT m.id, NULL, 'repair', 450.00, DATE '2026-11-21', 'Tyre puncture on the road to Betma', pg_temp.demo_user('9000000022')
FROM machine m WHERE m.code = 'TR-03'
UNION ALL
SELECT NULL, NULL, 'other', 6800.00, DATE '2026-06-05', 'Tarpaulin covers for the yard', pg_temp.demo_user('9000000021');

INSERT INTO subsidy_claim (machine_id, scheme_name, subsidy_percent, eligible_cost, status, submitted_on,
                           approved_on, received_amount, received_on)
SELECT m.id, x.scheme, x.percent, x.cost, x.status::subsidy_status, x.submitted_on, x.approved_on, x.received,
       x.received_on
FROM (VALUES
    ('CH-02', 'Farm machinery bank subsidy',      40.00, 2800000.00, 'received',  DATE '2024-10-01', DATE '2025-01-20', 1120000.00, DATE '2025-03-15'),
    ('SR-01', 'Crop residue management scheme',   50.00,  340000.00, 'approved',  DATE '2025-10-10', DATE '2026-02-12', NULL,       NULL),
    ('SR-02', 'Crop residue management scheme',   50.00,  340000.00, 'submitted', DATE '2026-09-20', NULL,              NULL,       NULL),
    ('TR-08', 'State tractor subsidy',            25.00,  780000.00, 'rejected',  DATE '2026-06-15', NULL,              NULL,       NULL),
    ('SD-05', 'Seed drill subsidy',               40.00,   65000.00, 'draft',     NULL,              NULL,              NULL,       NULL)
) AS x(machine_code, scheme, percent, cost, status, submitted_on, approved_on, received, received_on)
JOIN machine m ON m.code = x.machine_code;

-- =====================================================================
-- Workshop: services, a breakdown, a repair in progress, spare parts
-- =====================================================================
-- ASSUMPTION: the mechanic is a contact, not a login (issue #25).
-- Each tractor had its 250-hour service at 1000 hours in June, before the
-- check dates; the harvesters had theirs at 570 hours in March.
INSERT INTO machine_schedule (machine_id, kind, starts_at, ends_at, note)
SELECT m.id, 'service', pg_temp.demo_at(x.day, TIME '08:00'), pg_temp.demo_at(x.day, TIME '13:00'), '250-hour service'
FROM machine m
CROSS JOIN LATERAL (
    SELECT CASE WHEN m.code LIKE 'TR-%' THEN DATE '2026-06-09' + substr(m.code, 4)::int
                ELSE DATE '2026-03-19' + substr(m.code, 4)::int END AS day
) AS x
WHERE m.code LIKE 'TR-%' OR m.code LIKE 'CH-%';

INSERT INTO maintenance_event (machine_id, kind, reported_at, reported_by, engine_hours, description,
                               mechanic_contact, resolved_at, labour_cost)
SELECT ms.machine_id, 'scheduled_service', ms.starts_at + interval '15 minutes', pg_temp.demo_user('9000000022'),
       m.last_service_engine_hours, '250-hour service: oil, filters, greasing',
       'Iqbal Khan, workshop mechanic, 7000009500', ms.ends_at - interval '30 minutes',
       CASE WHEN m.code LIKE 'CH-%' THEN 3500 ELSE 1500 END
FROM machine_schedule ms
JOIN machine m ON m.id = ms.machine_id
WHERE ms.kind = 'service'
ORDER BY ms.starts_at;

-- TR-04 burst a hydraulic hose in July, after its morning job.
WITH block AS (
    INSERT INTO machine_schedule (machine_id, kind, starts_at, ends_at, note)
    SELECT id, 'breakdown', pg_temp.demo_at(DATE '2026-07-18', TIME '14:00'),
           pg_temp.demo_at(DATE '2026-07-18', TIME '18:00'), 'Hydraulic hose burst'
    FROM machine WHERE code = 'TR-04'
    RETURNING machine_id, starts_at, ends_at
)
INSERT INTO maintenance_event (machine_id, kind, reported_at, reported_by, engine_hours, description,
                               mechanic_contact, resolved_at, labour_cost)
SELECT b.machine_id, 'breakdown', b.starts_at, pg_temp.demo_user('9000000033'),
       coalesce((SELECT max(jc.hour_meter_end) FROM job_card jc
                 WHERE jc.machine_id = b.machine_id AND jc.ended_at <= b.starts_at), 1000),
       'Hydraulic hose burst while lifting the rotavator', 'Iqbal Khan, workshop mechanic, 7000009500',
       b.ends_at, 800
FROM block b;

-- CH-02's thresher belt wore out mid-harvest and was replaced.
INSERT INTO maintenance_event (machine_id, kind, reported_at, reported_by, engine_hours, description,
                               mechanic_contact, resolved_at, labour_cost)
SELECT m.id, 'repair', pg_temp.demo_at(DATE '2026-10-09', TIME '15:00'), pg_temp.demo_user('9000000039'),
       coalesce((SELECT max(jc.hour_meter_end) FROM job_card jc
                 WHERE jc.machine_id = m.id AND jc.ended_at <= pg_temp.demo_at(DATE '2026-10-09', TIME '15:00')), 875),
       'Thresher drum belt worn; replaced both belts', 'Iqbal Khan, workshop mechanic, 7000009500',
       pg_temp.demo_at(DATE '2026-10-09', TIME '18:30'), 1200
FROM machine m WHERE m.code = 'CH-02';

-- SD-05 is in the workshop now; its calendar is blocked until the repair is done.
UPDATE machine SET status = 'under_repair' WHERE code = 'SD-05';

INSERT INTO machine_schedule (machine_id, kind, starts_at, ends_at, note)
SELECT id, 'breakdown', pg_temp.demo_at(pg_temp.demo_today() - 1, TIME '10:00'),
       pg_temp.demo_at(pg_temp.demo_today() + 2, TIME '18:00'), 'Seed tubes blocked, coulter bent'
FROM machine WHERE code = 'SD-05';

INSERT INTO maintenance_event (machine_id, kind, reported_at, reported_by, engine_hours, description,
                               mechanic_contact, labour_cost)
SELECT id, 'repair', pg_temp.demo_at(pg_temp.demo_today() - 1, TIME '10:00'), pg_temp.demo_user('9000000021'),
       0, 'Seed tubes blocked and one coulter bent', 'Iqbal Khan, workshop mechanic, 7000009500', 0
FROM machine WHERE code = 'SD-05';

-- ASSUMPTION: part numbers, prices and reorder levels.
INSERT INTO spare_part (part_no, name, machine_type_id, reorder_level, unit_cost)
SELECT x.part_no, x.name, mt.id, x.reorder_level, x.unit_cost
FROM (VALUES
    ('TR-OF-01',    'Engine oil filter',             'tractor',           4,  450.00),
    ('TR-OIL-1L',   'Engine oil 15W-40, 1 litre',    'tractor',           20, 320.00),
    ('TR-HH-01',    'Hydraulic hose',                'tractor',           2,  1250.00),
    ('RV-BL-SET',   'Rotavator blade set (42)',      'rotavator',         1,  5400.00),
    ('SD-TUBE-01',  'Seed tube',                     'seed_drill',        5,  180.00),
    ('CH-BELT-TD',  'Thresher drum belt',            'combine_harvester', 1,  3800.00),
    ('CH-OF-01',    'Harvester oil filter',          'combine_harvester', 2,  900.00),
    ('SR-BL-01',    'Straw reaper blade',            'straw_reaper',      4,  650.00)
) AS x(part_no, name, type_code, reorder_level, unit_cost)
JOIN machine_type mt ON mt.code = x.type_code;

-- Stock is the sum of movements: purchases in, parts used on repairs out.
-- The belt stock is now zero, so the snapped belt in scene 6 needs a reorder.
INSERT INTO spare_part_movement (spare_part_id, kind, quantity, unit_cost, maintenance_event_id, moved_at, moved_by)
SELECT sp.id, 'purchase', x.quantity, sp.unit_cost, NULL, pg_temp.demo_at(x.day, TIME '11:00'),
       pg_temp.demo_user('9000000022')
FROM (VALUES
    ('TR-OF-01', 12, DATE '2026-03-01'), ('TR-OIL-1L', 100, DATE '2026-03-01'), ('TR-HH-01', 4, DATE '2026-03-01'),
    ('RV-BL-SET', 2, DATE '2026-03-01'), ('SD-TUBE-01', 10, DATE '2026-03-01'), ('CH-BELT-TD', 2, DATE '2026-03-01'),
    ('CH-OF-01', 6, DATE '2026-03-01'), ('SR-BL-01', 8, DATE '2026-09-01')
) AS x(part_no, quantity, day)
JOIN spare_part sp ON sp.part_no = x.part_no;

INSERT INTO spare_part_movement (spare_part_id, kind, quantity, unit_cost, maintenance_event_id, moved_at, moved_by)
SELECT sp.id, 'used', -x.quantity, sp.unit_cost, me.id, me.reported_at + interval '1 hour', me.reported_by
FROM maintenance_event me
JOIN machine m ON m.id = me.machine_id
JOIN machine_type mt ON mt.id = m.machine_type_id
JOIN (VALUES
    ('tractor',           'scheduled_service', 'TR-OF-01',   1),
    ('tractor',           'scheduled_service', 'TR-OIL-1L',  8),
    ('combine_harvester', 'scheduled_service', 'CH-OF-01',   2),
    ('tractor',           'breakdown',         'TR-HH-01',   1),
    ('combine_harvester', 'repair',            'CH-BELT-TD', 2),
    ('seed_drill',        'repair',            'SD-TUBE-01', 3)
) AS x(type_code, kind, part_no, quantity) ON x.type_code = mt.code AND x.kind = me.kind::text
JOIN spare_part sp ON sp.part_no = x.part_no
ORDER BY me.reported_at;

INSERT INTO spare_part_movement (spare_part_id, kind, quantity, unit_cost, moved_at, moved_by)
SELECT id, 'adjustment', -1, unit_cost, pg_temp.demo_at(DATE '2026-11-30', TIME '17:00'), pg_temp.demo_user('9000000022')
FROM spare_part WHERE part_no = 'SR-BL-01';   -- stock count found one blade cracked

-- =====================================================================
-- Today's inbox, open tools and messages
-- =====================================================================
-- Scene 1: Ramesh's missed call is the oldest new request. The farmer is not
-- linked yet: staff find him by phone when they call back.
INSERT INTO booking_request (channel, caller_phone, farmer_id, farmer_group_id, rental_service_id, note,
                             voice_note_path, parent_booking_id, received_at, status, handled_by, handled_at)
SELECT x.channel::request_channel, coalesce(f.phone, x.phone), CASE WHEN x.link THEN f.id END,
       CASE WHEN x.channel = 'group' THEN f.farmer_group_id END,
       rs.id, x.note, x.voice_note_path,
       CASE WHEN x.channel = 'system_followup'
            THEN (SELECT booking_id FROM demo_job
                  WHERE service_code = 'combine_harvester' AND outcome = 'confirmed' AND r_outcome >= 0.6
                  ORDER BY job_no LIMIT 1) END,
       pg_temp.demo_at(pg_temp.demo_today() + x.day_offset, x.at_time), x.status::request_status,
       CASE WHEN x.status <> 'new' THEN pg_temp.demo_user('9000000021') END,
       CASE WHEN x.status <> 'new' THEN pg_temp.demo_at(pg_temp.demo_today() + x.day_offset, x.at_time) + interval '1 hour' END
FROM (VALUES
    ('missed_call',     NULL,         '7000000001', false, NULL,                NULL, NULL, 0,  TIME '06:52', 'new'),
    ('missed_call',     '7000009001', NULL,         false, NULL,                NULL, NULL, 0,  TIME '07:05', 'new'),
    ('whatsapp_voice',  NULL,         '7000000412', true,  'tractor_rotavator', NULL, 'uploads/voice/today-0718.ogg', 0, TIME '07:18', 'new'),
    ('call',            NULL,         '7000000233', true,  'seed_drill',        'Wants a seed drill for 6 acres of wheat', NULL, 0, TIME '08:02', 'new'),
    ('walk_in',         NULL,         '7000000876', true,  'small_tools',       'Needs a sprayer for two days', NULL, 0, TIME '09:15', 'new'),
    ('group',           NULL,         'leader',     true,  'tractor_rotavator', 'Sarpanch booking for five farmers of the group', NULL, 0, TIME '09:40', 'new'),
    ('system_followup', NULL,         'followup',   true,  'straw_reaper',      'Replied to the straw reaper offer', NULL, 0, TIME '10:05', 'new'),
    ('call',            NULL,         '7000000654', true,  'tractor_rotavator', 'Will call again after checking the field', NULL, -1, TIME '11:30', 'called_back'),
    ('call',            NULL,         '7000000777', true,  'combine_harvester', 'Wanted a harvester tomorrow; both are due for service', NULL, -1, TIME '12:10', 'declined')
) AS x(channel, phone, farmer_phone, link, service_code, note, voice_note_path, day_offset, at_time, status)
LEFT JOIN farmer f ON f.phone = x.farmer_phone
    OR (x.farmer_phone = 'leader' AND f.id = (SELECT leader_farmer_id FROM farmer_group ORDER BY id LIMIT 1))
    OR (x.farmer_phone = 'followup' AND f.id = (SELECT farmer_id FROM demo_job
                                                WHERE service_code = 'combine_harvester' AND outcome = 'confirmed'
                                                  AND r_outcome >= 0.6 ORDER BY job_no LIMIT 1))
LEFT JOIN rental_service rs ON rs.code = x.service_code
ORDER BY x.day_offset, x.at_time;

-- Tools out now. SPR-07 (scene 5) was due back at the end of the day three days
-- ago, so returning it today is 3 late days, ₹900. SPR-01 stays in for the checks.
INSERT INTO tool_checkout (tool_id, farmer_id, checked_out_at, due_back_at, daily_rate, deposit_amount,
                           condition_out, checked_out_by, deposit_method)
SELECT t.id, f.id, x.checked_out_at, x.due_back_at, 300, 1000, t.condition, pg_temp.demo_user('9000000022'), 'cash'
FROM (
    SELECT 'SPR-07' AS code, '7000000002' AS farmer_phone,
           pg_temp.demo_at(pg_temp.demo_today() - 6, TIME '08:00') AS checked_out_at,
           pg_temp.demo_at(pg_temp.demo_today() - 2, TIME '00:00') - interval '1 minute' AS due_back_at
    UNION ALL
    SELECT format('SPR-%s', lpad(i::text, 2, '0')), '70000' || lpad((300 + i * 11)::text, 5, '0'),
           pg_temp.demo_at(pg_temp.demo_today() - 1 - i % 3, TIME '08:00'),
           -- SPR-11 to SPR-13 are overdue
           pg_temp.demo_at(pg_temp.demo_today() + CASE WHEN i >= 11 THEN -1 ELSE 3 - i % 3 END, TIME '18:00')
    FROM generate_series(2, 13) AS i
    WHERE i <> 7
    UNION ALL
    SELECT format('PMP-%s', lpad(i::text, 2, '0')), '70000' || lpad((600 + i * 13)::text, 5, '0'),
           pg_temp.demo_at(pg_temp.demo_today() - 2, TIME '09:00'),
           pg_temp.demo_at(pg_temp.demo_today() + 1, TIME '18:00')
    FROM generate_series(1, 3) AS i
) AS x
JOIN tool t ON t.code = x.code
JOIN farmer f ON f.phone = x.farmer_phone;

-- The checklists (migration 0014). Every tool left in order; a tool that came back worn,
-- damaged or lost failed the item its damage note names.
INSERT INTO tool_inspection (tool_checkout_id, stage, item, is_ok, note)
SELECT tc.id, 'out', item, true, NULL
FROM tool_checkout tc CROSS JOIN unnest(enum_range(NULL::tool_check_item)) AS item;

INSERT INTO tool_inspection (tool_checkout_id, stage, item, is_ok, note)
SELECT tc.id, 'in', checked.item, checked.item IS DISTINCT FROM failed.item,
       CASE WHEN checked.item = failed.item THEN tc.damage_note END
FROM tool_checkout tc
CROSS JOIN unnest(enum_range(NULL::tool_check_item)) AS checked (item)
CROSS JOIN LATERAL (
    SELECT CASE tc.condition_in WHEN 'lost'    THEN 'body'::tool_check_item
                                WHEN 'damaged' THEN 'tank_hose'::tool_check_item
                                WHEN 'worn'    THEN 'blade_nozzle'::tool_check_item END AS item
) AS failed
WHERE tc.returned_at IS NOT NULL;

-- The outbox: what each farmer was told, in their language.
INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key, status, created_at, sent_at)
SELECT 'sms', f.phone, 'booking_confirmed', f.preferred_language,
       pg_temp.demo_message('booking_confirmed', f.preferred_language, jsonb_build_object(
           'farmer_name', f.full_name,
           'service_name', CASE f.preferred_language WHEN 'hi' THEN rs.name_hi ELSE rs.name END,
           'date', to_char(j.day, 'DD/MM/YYYY'),
           'time', to_char(j.block_start AT TIME ZONE 'Asia/Kolkata', 'HH24:MI'),
           'field_label', fl.label, 'acres', fl.area_acres,
           'operator_name', u.full_name, 'operator_phone', u.phone)),
       'booking-confirmed:booking:' || j.booking_id, 'sent', j.queued_at + interval '1 hour',
       j.queued_at + interval '1 hour 1 minute'
FROM demo_job j
JOIN farmer f ON f.id = j.farmer_id
JOIN field fl ON fl.id = j.field_id
JOIN rental_service rs ON rs.code = j.service_code
JOIN app_user u ON u.phone = j.operator_phone
WHERE j.outcome <> 'cancelled'
ORDER BY j.job_no;

INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key, status, created_at, sent_at)
SELECT 'whatsapp', f.phone, 'job_completed', f.preferred_language,
       pg_temp.demo_message('job_completed', f.preferred_language, jsonb_build_object(
           'field_label', fl.label, 'quantity', jcb.billable_quantity,
           'unit', CASE WHEN f.preferred_language = 'hi'
                        THEN CASE jcb.billing_unit WHEN 'hour' THEN 'घंटे' ELSE 'एकड़' END
                        ELSE jcb.billing_unit::text || 's' END,
           'amount', round(jcb.billable_quantity * jcb.quoted_rate, 2), 'office_phone', '9000000021')),
       'job-completed:job-card:' || jcb.job_card_id, 'sent', jc.farmer_confirmed_at,
       jc.farmer_confirmed_at + interval '1 minute'
FROM job_card_billable jcb
JOIN job_card jc ON jc.id = jcb.job_card_id
JOIN booking b ON b.id = jcb.booking_id
JOIN farmer f ON f.id = b.farmer_id
JOIN field fl ON fl.id = b.field_id
ORDER BY jc.farmer_confirmed_at;

INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key, status, created_at, sent_at)
SELECT 'sms', f.phone, 'straw_reaper_offer', f.preferred_language,
       pg_temp.demo_message('straw_reaper_offer', f.preferred_language, jsonb_build_object('farmer_name', f.full_name)),
       'straw-reaper-offer:booking:' || j.booking_id, 'sent', j.ended_at + interval '1 hour',
       j.ended_at + interval '1 hour 1 minute'
FROM demo_job j
JOIN farmer f ON f.id = j.farmer_id
WHERE j.service_code = 'combine_harvester' AND j.outcome = 'confirmed'
ORDER BY j.job_no;

-- Dues reminders for Kharif bills still unpaid on 25 November.
INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key, status, created_at, sent_at)
SELECT 'sms', f.phone, 'dues_reminder', f.preferred_language,
       pg_temp.demo_message('dues_reminder', f.preferred_language,
                            jsonb_build_object('farmer_name', f.full_name, 'balance', d.owed)),
       format('dues-reminder:farmer:%s:2026-W48', f.id), 'sent',
       pg_temp.demo_at(DATE '2026-11-25', TIME '10:00'), pg_temp.demo_at(DATE '2026-11-25', TIME '10:01')
FROM (
    SELECT i.farmer_id,
           sum(il.amount) - coalesce((SELECT sum(p.amount) FROM payment p
                                      WHERE p.farmer_id = i.farmer_id
                                        AND p.received_at < pg_temp.demo_at(DATE '2026-11-25', TIME '10:00')), 0) AS owed
    FROM invoice i
    JOIN invoice_line il ON il.invoice_id = i.id
    WHERE NOT i.is_void AND i.issued_on = DATE '2026-10-20'
    GROUP BY i.farmer_id
) AS d
JOIN farmer f ON f.id = d.farmer_id
WHERE d.owed > 0
ORDER BY f.id;

-- Today: confirmations for tomorrow (one SMS failed), overdue tool reminders and
-- the callback promise for new requests, waiting to be sent.
INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key, status, created_at)
SELECT 'sms', f.phone, 'booking_confirmed', f.preferred_language,
       pg_temp.demo_message('booking_confirmed', f.preferred_language, jsonb_build_object(
           'farmer_name', f.full_name,
           'service_name', CASE f.preferred_language WHEN 'hi' THEN rs.name_hi ELSE rs.name END,
           'date', to_char(b.preferred_date, 'DD/MM/YYYY'),
           'time', to_char(ob.starts_at AT TIME ZONE 'Asia/Kolkata', 'HH24:MI'),
           'field_label', fl.label, 'acres', fl.area_acres,
           'operator_name', u.full_name, 'operator_phone', u.phone)),
       'booking-confirmed:booking:' || b.id,
       CASE WHEN row_number() OVER (ORDER BY b.id) = 2 THEN 'failed' ELSE 'queued' END::outbox_status,
       b.created_at + interval '1 hour'
FROM demo_open_block ob
JOIN booking b ON b.id = ob.booking_id
JOIN farmer f ON f.id = b.farmer_id
JOIN field fl ON fl.id = b.field_id
JOIN rental_service rs ON rs.id = b.rental_service_id
JOIN app_user u ON u.phone = ob.operator_phone
ORDER BY b.id;

INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key, created_at)
SELECT 'sms', f.phone, 'tool_overdue', f.preferred_language,
       pg_temp.demo_message('tool_overdue', f.preferred_language, jsonb_build_object(
           'farmer_name', f.full_name, 'tool_name', t.code,
           'due_date', to_char(tc.due_back_at AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY'),
           'daily_rate', tc.daily_rate)),
       format('tool-overdue:checkout:%s:%s', tc.id, pg_temp.demo_today()),
       pg_temp.demo_at(pg_temp.demo_today(), TIME '08:00')
FROM tool_checkout tc
JOIN tool t ON t.id = tc.tool_id
JOIN farmer f ON f.id = tc.farmer_id
WHERE tc.returned_at IS NULL AND tc.due_back_at < pg_temp.demo_at(pg_temp.demo_today(), TIME '08:00')
ORDER BY tc.id;

INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key, created_at)
SELECT 'sms', br.caller_phone, 'request_received', coalesce(f.preferred_language, 'hi'),
       pg_temp.demo_message('request_received', coalesce(f.preferred_language, 'hi'),
                            jsonb_build_object('queue_position', row_number() OVER (ORDER BY br.received_at))),
       'request-received:request:' || br.id, br.received_at + interval '2 minutes'
FROM booking_request br
LEFT JOIN farmer f ON f.id = br.farmer_id
WHERE br.status = 'new'
ORDER BY br.received_at;

-- The owner's read-only link for the partner, valid for a week.
INSERT INTO report_share (report, created_by, created_at, expires_at)
SELECT 'owner_summary', pg_temp.demo_user('9000000020'), now(), now() + interval '7 days';

-- Each demo job card's finished-field photo is also its first row in job_card_photo (migration 0008).
INSERT INTO job_card_photo (job_card_id, photo_path, taken_at, uploaded_by)
SELECT id, finished_field_photo_path, coalesce(ended_at, started_at), operator_id
FROM job_card
WHERE finished_field_photo_path IS NOT NULL;

COMMIT;
