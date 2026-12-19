-- =====================================================================
-- Reference data from the brief. Run after schema.sql.
-- Farmers, bookings and staff come from 0004_demo_data.sql.
-- Values marked ASSUMPTION are not in the brief: confirm or change them.
-- =====================================================================

BEGIN;

-- ASSUMPTION: the bigha size varies by district and sources disagree.
-- Set each district's factor from its land records. 0.25 makes "12 bigha = 3 acres".
INSERT INTO district (name, acres_per_bigha) VALUES
    ('Indore', 0.2500),
    ('Dewas',  0.2500),
    ('Dhar',   0.2500);

INSERT INTO machine_type (code, name, has_engine, service_interval_hours) VALUES
    ('tractor',           'Tractor',           true,  250),   -- ASSUMPTION: service interval
    ('rotavator',         'Rotavator',         false, NULL),
    ('seed_drill',        'Seed drill',        false, NULL),
    ('combine_harvester', 'Combine harvester', true,  250),   -- ASSUMPTION: service interval
    ('straw_reaper',      'Straw reaper',      false, NULL);

INSERT INTO rental_service (code, name, name_hi, billing_unit, needs_operator, is_take_home, deposit_amount) VALUES
    ('tractor_rotavator', 'Tractor + Rotavator', 'ट्रैक्टर + रोटावेटर', 'hour', true,  false, 0),
    ('seed_drill',        'Seed Drill',          'सीड ड्रिल',          'acre', true,  false, 0),
    ('combine_harvester', 'Combine Harvester',   'कंबाइन हार्वेस्टर',   'acre', true,  false, 0),
    ('straw_reaper',      'Straw Reaper',        'स्ट्रॉ रीपर',         'acre', true,  false, 0),
    ('small_tools',       'Small Tools',         'छोटे औज़ार',          'day',  false, true,  1000);

-- What each service ties up. A seed drill and a straw reaper are pulled by our tractor.
INSERT INTO service_requirement (rental_service_id, machine_type_id, quantity)
SELECT rs.id, mt.id, 1
FROM (VALUES
    ('tractor_rotavator', 'tractor'),
    ('tractor_rotavator', 'rotavator'),
    ('seed_drill',        'tractor'),
    ('seed_drill',        'seed_drill'),
    ('combine_harvester', 'combine_harvester'),
    ('straw_reaper',      'tractor'),
    ('straw_reaper',      'straw_reaper')
) AS req(service_code, type_code)
JOIN rental_service rs ON rs.code = req.service_code
JOIN machine_type mt   ON mt.code = req.type_code;

-- Standard rates from the brief. Straw reaper price is an ASSUMPTION.
INSERT INTO rate_card (rental_service_id, farmer_group_id, rate, valid_from)
SELECT rs.id, NULL, r.rate, DATE '2026-04-01'
FROM (VALUES
    ('tractor_rotavator', 1000.00),
    ('seed_drill',         900.00),
    ('combine_harvester', 2000.00),
    ('straw_reaper',      1200.00),
    ('small_tools',        300.00)
) AS r(service_code, rate)
JOIN rental_service rs ON rs.code = r.service_code;

-- Fleet from the brief: 8 tractors, 5 seed drills, 2 harvesters, 2 straw reapers.
-- ASSUMPTION: one rotavator per tractor.
INSERT INTO machine (code, machine_type_id, engine_hours, last_service_engine_hours)
SELECT format('%s-%s', prefix, lpad(n::text, 2, '0')), mt.id, hours, last_service
FROM (VALUES
    ('tractor',           'TR', 8, 1200.0, 1000.0),
    ('rotavator',         'RV', 8,    0.0,    0.0),
    ('seed_drill',        'SD', 5,    0.0,    0.0),
    ('combine_harvester', 'CH', 2,  900.0,  570.0),   -- CH-01 and CH-02 are 80 hours overdue
    ('straw_reaper',      'SR', 2,    0.0,    0.0)
) AS fleet(type_code, prefix, how_many, hours, last_service)
JOIN machine_type mt ON mt.code = fleet.type_code
CROSS JOIN LATERAL generate_series(1, fleet.how_many) AS n;

-- ASSUMPTION: 25 battery sprayers and 8 water pumps. Fewer than the 40 farmers who ask.
INSERT INTO tool (code, kind, rental_service_id)
SELECT format('%s-%s', prefix, lpad(n::text, 2, '0')), kind::tool_kind, rs.id
FROM (VALUES ('SPR', 'battery_sprayer', 25), ('PMP', 'water_pump', 8)) AS t(prefix, kind, how_many)
CROSS JOIN LATERAL generate_series(1, t.how_many) AS n
JOIN rental_service rs ON rs.code = 'small_tools';

INSERT INTO season (name, starts_on, ends_on) VALUES
    ('Kharif 2026',  DATE '2026-06-01', DATE '2026-10-31'),
    ('Rabi 2026-27', DATE '2026-11-01', DATE '2027-04-30');

-- Messages in simple Hindi, with English for staff.
INSERT INTO message_template (code, language, body) VALUES
    ('request_received', 'hi', 'नमस्ते, धरती एग्री रेंटल्स को आपका कॉल मिला। हम जल्द ही आपको वापस कॉल करेंगे। आपका नंबर कतार में {queue_position} है।'),
    ('request_received', 'en', 'Hello, Dharti Agri Rentals received your call. We will call you back soon. You are number {queue_position} in the queue.'),
    ('booking_confirmed', 'hi', 'नमस्ते {farmer_name} जी, आपकी {service_name} बुकिंग पक्की है। तारीख {date}, समय {time}, खेत {field_label} ({acres} एकड़)। ऑपरेटर {operator_name}, फ़ोन {operator_phone}। - धरती एग्री रेंटल्स'),
    ('booking_confirmed', 'en', 'Hello {farmer_name}, your {service_name} booking is confirmed for {date} at {time}, field {field_label} ({acres} acres). Operator {operator_name}, phone {operator_phone}. - Dharti Agri Rentals'),
    ('job_completed', 'hi', '{field_label} पर काम पूरा हुआ: {quantity} {unit}, राशि ₹{amount}। कोई सवाल हो तो {office_phone} पर कॉल करें।'),
    ('job_completed', 'en', 'Work finished on {field_label}: {quantity} {unit}, amount ₹{amount}. Questions? Call {office_phone}.'),
    ('dues_reminder', 'hi', 'नमस्ते {farmer_name} जी, धरती एग्री रेंटल्स का आपका बकाया ₹{balance} है। फसल बिकने के बाद नकद या UPI से भुगतान करें। धन्यवाद।'),
    ('dues_reminder', 'en', 'Hello {farmer_name}, you owe Dharti Agri Rentals ₹{balance}. Please pay by cash or UPI after your crop is sold. Thank you.'),
    ('breakdown_delay', 'hi', 'माफ़ कीजिए {farmer_name} जी, {machine_name} खराब हो गई है। आपका काम {new_time} पर होगा। हम आपको बताते रहेंगे।'),
    ('breakdown_delay', 'en', 'Sorry {farmer_name}, {machine_name} has broken down. Your job is moved to {new_time}. We will keep you posted.'),
    ('breakdown_wait', 'hi', 'माफ़ कीजिए {farmer_name} जी, {machine_name} खराब हो गई है, इसलिए आपके काम में देरी होगी। नया समय तय होते ही हम आपको बताएंगे। - धरती एग्री रेंटल्स'),
    ('breakdown_wait', 'en', 'Sorry {farmer_name}, the {machine_name} has broken down, so your job will be late. We will tell you the new time as soon as it is fixed. - Dharti Agri Rentals'),
    ('breakdown_alert', 'hi', '{machine_name} {village_name} में खराब हुई: {description}। इंजन घंटे {engine_hours}। तुरंत देखें।'),
    ('breakdown_alert', 'en', '{machine_name} broke down in {village_name}: {description}. Engine hours {engine_hours}. Please attend now.'),
    ('tool_overdue', 'hi', '{farmer_name} जी, {tool_name} लौटाने की तारीख {due_date} थी। देरी पर ₹{daily_rate} प्रति दिन लगेगा। कृपया जल्द लौटाएं।'),
    ('tool_overdue', 'en', '{farmer_name}, {tool_name} was due back on {due_date}. Late days cost ₹{daily_rate} each. Please return it soon.'),
    ('straw_reaper_offer', 'hi', '{farmer_name} जी, कटाई के बाद पराली न जलाएं। जलाने पर किसान सम्मान निधि और MSP बिक्री एक साल के लिए रुक सकती है। स्ट्रॉ रीपर के लिए इस नंबर पर मिस्ड कॉल दें।'),
    ('straw_reaper_offer', 'en', '{farmer_name}, please do not burn the stubble: you could lose Kisan Samman Nidhi and MSP sales for a year. Give a missed call on this number to book a straw reaper.');

COMMIT;
