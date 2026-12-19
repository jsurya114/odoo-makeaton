-- =====================================================================
-- Migration 0010: partners lend their equipment through us (issue #73).
--
-- A partner signs up on the login page and lists the machines they own.
-- The owner or staff check each listing and approve it with the partner's
-- share of the bill, or reject it with a reason. Approving turns the listing
-- into one ordinary machine row per unit, so booking, service due and the
-- dashboard treat a partner's tractor like our own.
--
-- The partner's wallet is calculated here, never stored:
--   partner_wallet_line  what each billed job on a partner machine earned
--   partner_wallet       earned, paid out and the balance per partner
-- A job done by several machines splits its bill evenly between them, and
-- each partner machine earns its share of its part. A void bill earns nothing.
-- =====================================================================

CREATE TYPE equipment_status    AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE equipment_condition AS ENUM ('new', 'good', 'fair', 'needs_repair');

-- One row per partner user: what we need to pay them.
CREATE TABLE partner (
    user_id   bigint    PRIMARY KEY,
    user_role user_role NOT NULL DEFAULT 'partner' CHECK (user_role = 'partner'),
    village_id integer  REFERENCES village (id),
    upi_id    text      CHECK (upi_id ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,64}$'),
    -- Only a user with the partner role can be a partner.
    CONSTRAINT partner_user_fkey FOREIGN KEY (user_id, user_role) REFERENCES app_user (id, role)
);

CREATE TABLE partner_equipment (
    id                        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    partner_id                bigint              NOT NULL REFERENCES partner (user_id),
    machine_type_id           smallint            NOT NULL REFERENCES machine_type (id),
    make_model                text                NOT NULL CHECK (length(trim(make_model)) > 0),
    quantity                  smallint            NOT NULL CHECK (quantity BETWEEN 1 AND 20),
    purchase_year             smallint            CHECK (purchase_year BETWEEN 1950 AND 2100),
    registration_no           text                CHECK (length(trim(registration_no)) > 0),
    condition                 equipment_condition NOT NULL,
    -- Only an engine has a meter and a service; the trigger below refuses them on an implement.
    engine_hours              numeric(9,1)        CHECK (engine_hours >= 0),
    last_service_on           date,
    last_service_engine_hours numeric(9,1)        CHECK (last_service_engine_hours >= 0),
    notes                     text,
    status                    equipment_status    NOT NULL DEFAULT 'pending',
    partner_share_percent     numeric(5,2)        CHECK (partner_share_percent > 0 AND partner_share_percent <= 100),
    reviewed_by               bigint              REFERENCES app_user (id),
    reviewed_at               timestamptz,
    reject_reason             text,
    created_at                timestamptz         NOT NULL DEFAULT now(),
    CONSTRAINT service_within_meter CHECK (last_service_engine_hours <= engine_hours),
    CONSTRAINT service_not_in_future CHECK (last_service_on <= (created_at AT TIME ZONE 'Asia/Kolkata')::date),
    CONSTRAINT review_names_reviewer CHECK ((status = 'pending') = (reviewed_by IS NULL AND reviewed_at IS NULL)),
    CONSTRAINT approval_sets_share CHECK ((status = 'approved') = (partner_share_percent IS NOT NULL)),
    CONSTRAINT rejection_is_explained CHECK (
        (status = 'rejected') = (reject_reason IS NOT NULL AND length(trim(reject_reason)) > 0)
    )
);

CREATE INDEX partner_equipment_partner_idx ON partner_equipment (partner_id, id DESC);
CREATE INDEX partner_equipment_status_idx  ON partner_equipment (status, created_at);

-- A meter or a service only on an engine, and a review is final: once approved or rejected,
-- the listing and the partner's share never change, so past earnings never move.
CREATE FUNCTION check_partner_equipment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF (NEW.engine_hours IS NOT NULL OR NEW.last_service_on IS NOT NULL OR NEW.last_service_engine_hours IS NOT NULL)
       AND NOT (SELECT has_engine FROM machine_type WHERE id = NEW.machine_type_id) THEN
        RAISE EXCEPTION USING
            ERRCODE = 'check_violation', CONSTRAINT = 'equipment_meter_needs_engine',
            MESSAGE = 'Only a machine with an engine has a meter and a service';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status <> 'pending' THEN
        RAISE EXCEPTION USING
            ERRCODE = 'check_violation', CONSTRAINT = 'equipment_review_is_final',
            MESSAGE = 'This listing has been reviewed and cannot change';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER partner_equipment_check
    BEFORE INSERT OR UPDATE ON partner_equipment
    FOR EACH ROW EXECUTE FUNCTION check_partner_equipment();

-- Each unit of an approved listing is one machine.
ALTER TABLE machine ADD COLUMN partner_equipment_id integer REFERENCES partner_equipment (id);
CREATE INDEX machine_partner_equipment_idx ON machine (partner_equipment_id) WHERE partner_equipment_id IS NOT NULL;

CREATE TABLE partner_payout (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    partner_id  bigint         NOT NULL REFERENCES partner (user_id),
    amount      numeric(12,2)  NOT NULL CHECK (amount > 0),
    paid_on     date           NOT NULL,
    method      payment_method NOT NULL,
    reference   text,
    recorded_by bigint         NOT NULL REFERENCES app_user (id),
    recorded_at timestamptz    NOT NULL DEFAULT now(),
    -- A UPI or bank payment can be traced; cash needs no reference.
    CONSTRAINT payout_has_reference CHECK (method = 'cash' OR (reference IS NOT NULL AND length(trim(reference)) > 0))
);

CREATE INDEX partner_payout_partner_idx ON partner_payout (partner_id, paid_on DESC, id DESC);

-- What each billed job on a partner machine earned the partner.
CREATE VIEW partner_wallet_line AS
WITH job_machine AS (
    SELECT DISTINCT booking_id, machine_id
    FROM machine_schedule
    WHERE kind = 'job' AND NOT is_cancelled
), job_share AS (
    SELECT booking_id, machine_id, count(*) OVER (PARTITION BY booking_id) AS machines
    FROM job_machine
)
SELECT pe.partner_id,
       il.id                    AS invoice_line_id,
       i.invoice_no,
       i.issued_on,
       m.id                     AS machine_id,
       m.code                   AS machine_code,
       il.description,
       il.amount                AS line_amount,
       js.machines,
       pe.partner_share_percent,
       round(il.amount / js.machines * pe.partner_share_percent / 100, 2) AS partner_amount
FROM invoice_line il
JOIN invoice i            ON i.id = il.invoice_id AND NOT i.is_void
JOIN job_card jc          ON jc.id = il.job_card_id
JOIN job_share js         ON js.booking_id = jc.booking_id
JOIN machine m            ON m.id = js.machine_id
JOIN partner_equipment pe ON pe.id = m.partner_equipment_id;

CREATE VIEW partner_wallet AS
SELECT p.user_id                                                        AS partner_id,
       coalesce(earned.amount, 0)::numeric(12,2)                         AS earned,
       coalesce(paid.amount, 0)::numeric(12,2)                           AS paid_out,
       (coalesce(earned.amount, 0) - coalesce(paid.amount, 0))::numeric(12,2) AS balance
FROM partner p
LEFT JOIN (SELECT partner_id, sum(partner_amount) AS amount FROM partner_wallet_line GROUP BY partner_id) earned
       ON earned.partner_id = p.user_id
LEFT JOIN (SELECT partner_id, sum(amount) AS amount FROM partner_payout GROUP BY partner_id) paid
       ON paid.partner_id = p.user_id;

-- The demo partner already in the seed data gets a partner row when the seed runs (0004_demo_data.sql).
