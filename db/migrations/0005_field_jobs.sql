-- =====================================================================
-- 0005: what an operator needs in the field.
--
--   1. operator_job: one row per job on an operator's calendar, with the
--      farmer, field, machine and job card state the phone screen shows.
--      The job-cards module reads this view instead of reaching into the
--      booking, schedule and farmer tables.
--   2. field_cash: cash an operator collected from a farmer on site. It is
--      recorded against the job card, and stays "with the operator" until
--      an office user marks it handed over. The payments module turns a
--      handed-over amount into a payment; nothing here touches khata.
--
-- Rules use SQLSTATE 23514 with a constraint name, like every other rule.
-- =====================================================================
BEGIN;

-- ---------- 1. The operator's jobs ----------
CREATE VIEW operator_job AS
SELECT os.operator_id,
       b.id                     AS booking_id,
       os.starts_at,
       os.ends_at,
       f.id                     AS farmer_id,
       f.full_name              AS farmer_name,
       f.phone                  AS farmer_phone,
       fl.label                 AS field_label,
       fl.area_acres,
       v.name                   AS village_name,
       v.name_hi                AS village_name_hi,
       rs.name                  AS service_name,
       rs.name_hi               AS service_name_hi,
       rs.billing_unit,
       ms.machine_id,
       m.code                   AS machine_code,
       m.engine_hours           AS machine_engine_hours,
       jc.id                    AS job_card_id,
       jc.started_at            AS job_started_at,
       jc.ended_at              AS job_ended_at,
       jc.farmer_confirmed_at   AS job_confirmed_at
FROM operator_schedule os
JOIN booking b          ON b.id = os.booking_id
JOIN farmer f           ON f.id = b.farmer_id
JOIN field fl           ON fl.id = b.field_id
JOIN village v          ON v.id = fl.village_id
JOIN rental_service rs  ON rs.id = b.rental_service_id
-- The engine machine of the same slot as the operator's block. A service can need an attachment as well as a
-- tractor, and only the machine with an engine has the hour meter the job card records, so attachments are left
-- out. Pairing by overlap keeps a booking that briefly holds two live slots (a reschedule) to one row per slot.
JOIN machine_schedule ms ON ms.booking_id = b.id AND ms.kind = 'job' AND NOT ms.is_cancelled
                        AND tstzrange(ms.starts_at, ms.ends_at, '[)') && tstzrange(os.starts_at, os.ends_at, '[)')
JOIN machine m          ON m.id = ms.machine_id
JOIN machine_type mt    ON mt.id = m.machine_type_id AND mt.has_engine
LEFT JOIN job_card jc   ON jc.booking_id = b.id
WHERE os.kind = 'job'
  AND NOT os.is_cancelled
  AND b.status <> 'cancelled';

COMMENT ON VIEW operator_job IS
    'An operator''s jobs with farmer, field, machine and job card state. One row per booking on the operator''s calendar.';

-- ---------- 2. Cash collected in the field ----------
CREATE TABLE field_cash (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_card_id    bigint        NOT NULL REFERENCES job_card (id),
    amount         numeric(12,2) NOT NULL CHECK (amount > 0),
    collected_by   bigint        NOT NULL REFERENCES app_user (id),
    collected_at   timestamptz   NOT NULL DEFAULT now(),
    handed_over_at timestamptz,
    handed_over_to bigint        REFERENCES app_user (id),
    CONSTRAINT handover_is_complete CHECK ((handed_over_at IS NULL) = (handed_over_to IS NULL)),
    CONSTRAINT handover_after_collection CHECK (handed_over_at IS NULL OR handed_over_at >= collected_at)
);

COMMENT ON TABLE field_cash IS
    'Cash an operator took from a farmer on site. Open until an office user marks it handed over.';
COMMENT ON COLUMN field_cash.handed_over_to IS 'The office user who received the cash from the operator';

CREATE INDEX field_cash_job_card_idx ON field_cash (job_card_id);
-- The office screen lists cash still with operators, oldest first.
CREATE INDEX field_cash_open_idx ON field_cash (collected_at) WHERE handed_over_at IS NULL;

COMMIT;
