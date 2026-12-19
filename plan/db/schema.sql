-- =====================================================================
-- Dharti Agri Rentals: database schema (PostgreSQL 15+)
--
-- Every section names the scene of the brief it serves.
-- Design rules:
--   * Store facts once. Balances, stock, settlements and reports are views.
--   * Rules that must never break are enforced by the database itself:
--     no double booking, no overlapping rates, one open checkout per tool.
--   * Money is numeric(12,2). Times are timestamptz. Areas are stored in acres.
-- =====================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;  -- "=" on ids inside EXCLUDE constraints
CREATE EXTENSION IF NOT EXISTS pg_trgm;     -- fast fuzzy farmer search by name

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
CREATE TYPE user_role           AS ENUM ('owner', 'office', 'operator', 'mechanic');
CREATE TYPE request_channel     AS ENUM ('call', 'missed_call', 'whatsapp_voice', 'walk_in', 'group', 'system_followup');
CREATE TYPE request_status      AS ENUM ('new', 'called_back', 'booked', 'declined');
CREATE TYPE area_unit           AS ENUM ('acre', 'bigha');
CREATE TYPE crop                AS ENUM ('soybean', 'wheat', 'other');
CREATE TYPE billing_unit        AS ENUM ('hour', 'acre', 'day');
CREATE TYPE line_unit           AS ENUM ('hour', 'acre', 'day', 'item');
CREATE TYPE booking_status      AS ENUM ('queued', 'scheduled', 'in_progress', 'completed', 'cancelled');
CREATE TYPE machine_status      AS ENUM ('available', 'under_repair', 'retired');
CREATE TYPE machine_block_kind  AS ENUM ('job', 'service', 'breakdown');
CREATE TYPE operator_block_kind AS ENUM ('job', 'leave');
CREATE TYPE tool_kind           AS ENUM ('battery_sprayer', 'water_pump');
CREATE TYPE tool_condition      AS ENUM ('good', 'worn', 'damaged', 'lost');
CREATE TYPE maintenance_kind    AS ENUM ('scheduled_service', 'repair', 'breakdown');
CREATE TYPE part_movement_kind  AS ENUM ('purchase', 'used', 'adjustment');
CREATE TYPE payment_method      AS ENUM ('cash', 'upi', 'bank_transfer');
CREATE TYPE outbox_channel      AS ENUM ('sms', 'whatsapp');
CREATE TYPE outbox_status       AS ENUM ('queued', 'sent', 'failed');
CREATE TYPE expense_category    AS ENUM ('loan_emi', 'insurance', 'salary', 'repair', 'other');
CREATE TYPE subsidy_status      AS ENUM ('draft', 'submitted', 'approved', 'received', 'rejected');
CREATE TYPE language_code       AS ENUM ('hi', 'en');

-- ---------------------------------------------------------------------
-- People: staff accounts
-- ---------------------------------------------------------------------
CREATE TABLE app_user (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name     text        NOT NULL CHECK (length(trim(full_name)) > 0),
    phone         text        NOT NULL UNIQUE CHECK (phone ~ '^[6-9][0-9]{9}$'),
    role          user_role   NOT NULL,
    password_hash text        NOT NULL,
    hourly_wage   numeric(8,2) CHECK (hourly_wage >= 0),
    is_active     boolean     NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT operator_has_wage CHECK (role <> 'operator' OR hourly_wage IS NOT NULL),
    -- Lets other tables require "this user is an operator" with a foreign key.
    CONSTRAINT app_user_id_role_key UNIQUE (id, role)
);

-- ---------------------------------------------------------------------
-- Scene 1, "Calls before the monsoon": places, farmers, fields
-- ---------------------------------------------------------------------
CREATE TABLE district (
    id              smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name            text NOT NULL UNIQUE,
    -- A bigha differs by district, so the conversion is data, not code.
    acres_per_bigha numeric(6,4) NOT NULL CHECK (acres_per_bigha > 0 AND acres_per_bigha < 5)
);

CREATE TABLE village (
    id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    district_id smallint NOT NULL REFERENCES district (id),
    name        text NOT NULL,
    name_hi     text,
    -- Used to estimate driving time between villages.
    latitude    numeric(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude   numeric(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    UNIQUE (district_id, name)
);

CREATE TABLE farmer_group (
    id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name             text    NOT NULL,
    village_id       integer NOT NULL REFERENCES village (id),
    leader_farmer_id bigint,  -- foreign key added after farmer
    UNIQUE (village_id, name)
);

CREATE TABLE farmer (
    id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name          text          NOT NULL CHECK (length(trim(full_name)) > 0),
    phone              text          NOT NULL UNIQUE CHECK (phone ~ '^[6-9][0-9]{9}$'),
    village_id         integer       NOT NULL REFERENCES village (id),
    farmer_group_id    integer       REFERENCES farmer_group (id),
    preferred_language language_code NOT NULL DEFAULT 'hi',
    created_at         timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE farmer_group
    ADD CONSTRAINT farmer_group_leader_fkey FOREIGN KEY (leader_farmer_id) REFERENCES farmer (id);

CREATE TABLE field (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    farmer_id    bigint    NOT NULL REFERENCES farmer (id),
    village_id   integer   NOT NULL REFERENCES village (id),
    label        text      NOT NULL CHECK (length(trim(label)) > 0),   -- "Near the canal"
    -- Saved once, in acres. What the farmer said is kept for the record.
    area_acres   numeric(7,2) NOT NULL CHECK (area_acres > 0 AND area_acres <= 500),
    entered_area numeric(8,2) NOT NULL CHECK (entered_area > 0),
    entered_unit area_unit    NOT NULL,
    created_at   timestamptz  NOT NULL DEFAULT now(),
    UNIQUE (farmer_id, label),
    -- Target for the booking foreign key that checks the field belongs to the farmer.
    CONSTRAINT field_id_farmer_key UNIQUE (id, farmer_id)
);

-- ---------------------------------------------------------------------
-- What Dharti hires out: machines, tools, services, rates
-- ---------------------------------------------------------------------
CREATE TABLE machine_type (
    id                     smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code                   text    NOT NULL UNIQUE,   -- tractor, rotavator, seed_drill ...
    name                   text    NOT NULL,
    has_engine             boolean NOT NULL,
    service_interval_hours integer CHECK (service_interval_hours > 0),
    CONSTRAINT engine_needs_interval CHECK (has_engine = (service_interval_hours IS NOT NULL))
);

CREATE TABLE rental_service (
    id             smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code           text         NOT NULL UNIQUE,
    name           text         NOT NULL,
    name_hi        text         NOT NULL,
    billing_unit   billing_unit NOT NULL,
    needs_operator boolean      NOT NULL,
    is_take_home   boolean      NOT NULL DEFAULT false,   -- small tools leave with the farmer
    deposit_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
    CONSTRAINT take_home_has_no_operator CHECK (NOT (is_take_home AND needs_operator))
);

-- A seed drill booking needs a drill AND a tractor (and an operator).
-- This is why "twenty bookings chase 8 tractors".
CREATE TABLE service_requirement (
    rental_service_id smallint NOT NULL REFERENCES rental_service (id),
    machine_type_id   smallint NOT NULL REFERENCES machine_type (id),
    quantity          smallint NOT NULL DEFAULT 1 CHECK (quantity > 0),
    PRIMARY KEY (rental_service_id, machine_type_id)
);

-- Standard rate when farmer_group_id is null, an agreed group rate otherwise.
-- Two rates for the same service and group can never overlap in time.
CREATE TABLE rate_card (
    id                integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rental_service_id smallint      NOT NULL REFERENCES rental_service (id),
    farmer_group_id   integer       REFERENCES farmer_group (id),
    rate              numeric(10,2) NOT NULL CHECK (rate > 0),
    valid_from        date          NOT NULL,
    valid_to          date,         -- null means open-ended
    CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT rate_card_no_overlap EXCLUDE USING gist (
        rental_service_id WITH =,
        (coalesce(farmer_group_id, 0)) WITH =,
        daterange(valid_from, valid_to, '[]') WITH &&
    )
);

CREATE TABLE machine (
    id                        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code                      text     NOT NULL UNIQUE,   -- TR-01
    machine_type_id           smallint NOT NULL REFERENCES machine_type (id),
    make_model                text,
    purchased_on              date,
    purchase_cost             numeric(12,2) CHECK (purchase_cost >= 0),
    engine_hours              numeric(9,1)  NOT NULL DEFAULT 0 CHECK (engine_hours >= 0),
    last_service_engine_hours numeric(9,1)  NOT NULL DEFAULT 0 CHECK (last_service_engine_hours >= 0),
    status                    machine_status NOT NULL DEFAULT 'available',
    CHECK (last_service_engine_hours <= engine_hours)
);

CREATE TABLE tool (
    id                integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code              text           NOT NULL UNIQUE,   -- SPR-07
    kind              tool_kind      NOT NULL,
    rental_service_id smallint       NOT NULL REFERENCES rental_service (id),
    condition         tool_condition NOT NULL DEFAULT 'good',
    is_active         boolean        NOT NULL DEFAULT true
);

CREATE TABLE season (
    id        smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name      text NOT NULL UNIQUE,   -- Kharif 2026, Rabi 2026-27
    starts_on date NOT NULL,
    ends_on   date NOT NULL,
    CHECK (ends_on > starts_on),
    CONSTRAINT season_no_overlap EXCLUDE USING gist (daterange(starts_on, ends_on, '[]') WITH &&)
);

-- ---------------------------------------------------------------------
-- Scene 1 and 2: requests (nothing is lost) and bookings (fair queue)
-- ---------------------------------------------------------------------
CREATE TABLE booking_request (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    channel           request_channel NOT NULL,
    caller_phone      text            NOT NULL CHECK (caller_phone ~ '^[6-9][0-9]{9}$'),
    farmer_id         bigint          REFERENCES farmer (id),        -- null until identified
    farmer_group_id   integer         REFERENCES farmer_group (id),  -- sarpanch booking for a group
    rental_service_id smallint        REFERENCES rental_service (id),
    note              text,
    voice_note_path   text,
    parent_booking_id bigint,         -- straw reaper follow-up of a harvest; FK added below
    received_at       timestamptz     NOT NULL DEFAULT now(),
    status            request_status  NOT NULL DEFAULT 'new',
    handled_by        bigint          REFERENCES app_user (id),
    handled_at        timestamptz,
    CONSTRAINT handled_request_has_handler CHECK (status = 'new' OR (handled_by IS NOT NULL AND handled_at IS NOT NULL)),
    CONSTRAINT followup_has_parent CHECK ((channel = 'system_followup') = (parent_booking_id IS NOT NULL))
);

CREATE TABLE booking (
    id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_request_id    bigint         REFERENCES booking_request (id),
    farmer_id             bigint         NOT NULL REFERENCES farmer (id),
    field_id              bigint,        -- null for take-home tools
    rental_service_id     smallint       NOT NULL REFERENCES rental_service (id),
    season_id             smallint       NOT NULL REFERENCES season (id),
    crop                  crop,
    preferred_date        date           NOT NULL,
    -- Fair order: when the farmer first asked. Never edited.
    queued_at             timestamptz    NOT NULL,
    -- Jumping the queue is allowed only with a written reason and a name.
    queue_priority        smallint       NOT NULL DEFAULT 0 CHECK (queue_priority BETWEEN 0 AND 9),
    queue_override_reason text,
    queue_override_by     bigint         REFERENCES app_user (id),
    -- Snapshot of the rate card when booked, so later rate changes do not move old bills.
    quoted_rate           numeric(10,2)  NOT NULL CHECK (quoted_rate > 0),
    estimated_quantity    numeric(8,2)   NOT NULL CHECK (estimated_quantity > 0),
    status                booking_status NOT NULL DEFAULT 'queued',
    cancel_reason         text,
    created_by            bigint         NOT NULL REFERENCES app_user (id),
    created_at            timestamptz    NOT NULL DEFAULT now(),
    -- The field must belong to the same farmer.
    CONSTRAINT booking_field_of_farmer_fkey FOREIGN KEY (field_id, farmer_id) REFERENCES field (id, farmer_id),
    CONSTRAINT override_is_explained CHECK (
        (queue_priority = 0 AND queue_override_reason IS NULL AND queue_override_by IS NULL)
        OR (queue_priority > 0 AND length(trim(queue_override_reason)) > 0 AND queue_override_by IS NOT NULL)
    ),
    CONSTRAINT cancel_is_explained CHECK (status <> 'cancelled' OR length(trim(cancel_reason)) > 0)
);

ALTER TABLE booking_request
    ADD CONSTRAINT booking_request_parent_fkey FOREIGN KEY (parent_booking_id) REFERENCES booking (id);

-- Machine calendar. Jobs, services and breakdowns share one table,
-- so a broken machine can never be booked either.
-- starts_at includes the drive from the previous village (travel_minutes).
CREATE TABLE machine_schedule (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    machine_id     integer            NOT NULL REFERENCES machine (id),
    kind           machine_block_kind NOT NULL,
    booking_id     bigint             REFERENCES booking (id),
    starts_at      timestamptz        NOT NULL,
    ends_at        timestamptz        NOT NULL,
    travel_minutes smallint           NOT NULL DEFAULT 0 CHECK (travel_minutes BETWEEN 0 AND 600),
    is_cancelled   boolean            NOT NULL DEFAULT false,
    note           text,
    CHECK (ends_at > starts_at),
    CONSTRAINT job_has_booking CHECK ((kind = 'job') = (booking_id IS NOT NULL)),
    -- "One machine must never be promised to two farmers at the same time."
    CONSTRAINT machine_no_double_booking EXCLUDE USING gist (
        machine_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (NOT is_cancelled)
);

-- Operator calendar. Leave (gone home to sow) blocks bookings too.
CREATE TABLE operator_schedule (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    operator_id    bigint              NOT NULL,
    operator_role  user_role           NOT NULL DEFAULT 'operator' CHECK (operator_role = 'operator'),
    kind           operator_block_kind NOT NULL,
    booking_id     bigint              REFERENCES booking (id),
    starts_at      timestamptz         NOT NULL,
    ends_at        timestamptz         NOT NULL,
    is_cancelled   boolean             NOT NULL DEFAULT false,
    note           text,
    CHECK (ends_at > starts_at),
    CONSTRAINT operator_schedule_operator_fkey FOREIGN KEY (operator_id, operator_role) REFERENCES app_user (id, role),
    CONSTRAINT job_has_booking CHECK ((kind = 'job') = (booking_id IS NOT NULL)),
    CONSTRAINT operator_no_double_booking EXCLUDE USING gist (
        operator_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (NOT is_cancelled)
);

-- ---------------------------------------------------------------------
-- Scene 3, "Stuck in the black soil": job card and diesel
-- ---------------------------------------------------------------------
CREATE TABLE job_card (
    id                        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id                bigint       NOT NULL UNIQUE REFERENCES booking (id),
    machine_id                integer      NOT NULL REFERENCES machine (id),   -- the engine whose meter is read
    operator_id               bigint       NOT NULL,
    operator_role             user_role    NOT NULL DEFAULT 'operator' CHECK (operator_role = 'operator'),
    started_at                timestamptz  NOT NULL,
    ended_at                  timestamptz,
    hour_meter_start          numeric(9,1) NOT NULL CHECK (hour_meter_start >= 0),
    hour_meter_end            numeric(9,1),
    -- Stuck in mud: recorded, explained, and not billed.
    downtime_minutes          smallint     NOT NULL DEFAULT 0 CHECK (downtime_minutes >= 0),
    downtime_reason           text,
    area_covered_acres        numeric(7,2) CHECK (area_covered_acres > 0),
    finished_field_photo_path text,
    farmer_confirmed_at       timestamptz,
    farmer_dispute_note       text,
    CONSTRAINT job_card_operator_fkey FOREIGN KEY (operator_id, operator_role) REFERENCES app_user (id, role),
    CHECK (ended_at IS NULL OR ended_at > started_at),
    CHECK (hour_meter_end IS NULL OR hour_meter_end >= hour_meter_start),
    CONSTRAINT downtime_is_explained CHECK (downtime_minutes = 0 OR length(trim(downtime_reason)) > 0),
    CONSTRAINT downtime_within_meter CHECK (
        hour_meter_end IS NULL OR downtime_minutes <= (hour_meter_end - hour_meter_start) * 60
    ),
    -- The farmer can only confirm a finished, evidenced job.
    CONSTRAINT confirm_needs_evidence CHECK (
        farmer_confirmed_at IS NULL
        OR (ended_at IS NOT NULL AND hour_meter_end IS NOT NULL AND finished_field_photo_path IS NOT NULL)
    )
);

CREATE TABLE fuel_log (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    machine_id          integer       NOT NULL REFERENCES machine (id),
    job_card_id         bigint        REFERENCES job_card (id),
    litres              numeric(6,1)  NOT NULL CHECK (litres > 0 AND litres <= 500),
    amount              numeric(10,2) NOT NULL CHECK (amount > 0),
    engine_hours_at_fill numeric(9,1) NOT NULL CHECK (engine_hours_at_fill >= 0),
    filled_at           timestamptz   NOT NULL DEFAULT now(),
    filled_by           bigint        NOT NULL REFERENCES app_user (id)
);

-- ---------------------------------------------------------------------
-- Scene 4, "Whitefly in August": tools against a deposit
-- ---------------------------------------------------------------------
CREATE TABLE tool_checkout (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tool_id          integer        NOT NULL REFERENCES tool (id),
    farmer_id        bigint         NOT NULL REFERENCES farmer (id),
    booking_id       bigint         REFERENCES booking (id),
    checked_out_at   timestamptz    NOT NULL DEFAULT now(),
    due_back_at      timestamptz    NOT NULL,
    daily_rate       numeric(8,2)   NOT NULL CHECK (daily_rate > 0),
    deposit_amount   numeric(8,2)   NOT NULL CHECK (deposit_amount >= 0),
    condition_out    tool_condition NOT NULL CHECK (condition_out IN ('good', 'worn')),
    checked_out_by   bigint         NOT NULL REFERENCES app_user (id),
    returned_at      timestamptz,
    condition_in     tool_condition,
    damage_note      text,
    damage_charge    numeric(8,2)   NOT NULL DEFAULT 0 CHECK (damage_charge >= 0),
    deposit_refunded numeric(8,2),
    checked_in_by    bigint         REFERENCES app_user (id),
    CHECK (due_back_at > checked_out_at),
    CHECK (returned_at IS NULL OR returned_at >= checked_out_at),
    CONSTRAINT return_is_complete CHECK (
        (returned_at IS NULL AND condition_in IS NULL AND checked_in_by IS NULL AND deposit_refunded IS NULL)
        OR (returned_at IS NOT NULL AND condition_in IS NOT NULL AND checked_in_by IS NOT NULL AND deposit_refunded IS NOT NULL)
    ),
    CONSTRAINT damage_is_explained CHECK (damage_charge = 0 OR length(trim(damage_note)) > 0),
    CONSTRAINT refund_within_deposit CHECK (deposit_refunded IS NULL OR deposit_refunded BETWEEN 0 AND deposit_amount)
);

-- A tool can be with only one farmer at a time.
CREATE UNIQUE INDEX tool_checkout_one_open_per_tool ON tool_checkout (tool_id) WHERE returned_at IS NULL;

-- ---------------------------------------------------------------------
-- Scene 5, "The wheat harvest": maintenance by engine hours, spare parts
-- ---------------------------------------------------------------------
CREATE TABLE maintenance_event (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    machine_id   integer          NOT NULL REFERENCES machine (id),
    kind         maintenance_kind NOT NULL,
    reported_at  timestamptz      NOT NULL DEFAULT now(),
    reported_by  bigint           NOT NULL REFERENCES app_user (id),
    engine_hours numeric(9,1)     NOT NULL CHECK (engine_hours >= 0),
    description  text             NOT NULL CHECK (length(trim(description)) > 0),
    mechanic_id  bigint           REFERENCES app_user (id),
    resolved_at  timestamptz,
    labour_cost  numeric(10,2)    NOT NULL DEFAULT 0 CHECK (labour_cost >= 0),
    CHECK (resolved_at IS NULL OR resolved_at >= reported_at)
);

CREATE TABLE spare_part (
    id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    part_no         text          NOT NULL UNIQUE,
    name            text          NOT NULL,
    machine_type_id smallint      NOT NULL REFERENCES machine_type (id),
    reorder_level   integer       NOT NULL DEFAULT 1 CHECK (reorder_level >= 0),
    unit_cost       numeric(10,2) NOT NULL CHECK (unit_cost >= 0)
);

-- Stock is the sum of movements (see spare_part_stock). Never stored twice.
CREATE TABLE spare_part_movement (
    id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    spare_part_id        integer            NOT NULL REFERENCES spare_part (id),
    kind                 part_movement_kind NOT NULL,
    quantity             integer            NOT NULL CHECK (quantity <> 0),
    unit_cost            numeric(10,2)      NOT NULL CHECK (unit_cost >= 0),
    maintenance_event_id bigint             REFERENCES maintenance_event (id),
    moved_at             timestamptz        NOT NULL DEFAULT now(),
    moved_by             bigint             NOT NULL REFERENCES app_user (id),
    CONSTRAINT purchase_adds_stock CHECK (kind <> 'purchase' OR quantity > 0),
    CONSTRAINT use_names_the_repair CHECK (kind <> 'used' OR (quantity < 0 AND maintenance_event_id IS NOT NULL))
);

-- ---------------------------------------------------------------------
-- Scene 6, "The owner, after the wheat is sold": bills, khata, costs
-- ---------------------------------------------------------------------
CREATE TABLE invoice (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    invoice_no  text        NOT NULL UNIQUE,   -- DAR/2026-27/000123
    farmer_id   bigint      NOT NULL REFERENCES farmer (id),
    issued_on   date        NOT NULL DEFAULT current_date,
    due_on      date        NOT NULL,
    tax_note    text        NOT NULL DEFAULT 'Hire of agricultural machinery: no GST charged',
    is_void     boolean     NOT NULL DEFAULT false,
    void_reason text,
    created_by  bigint      NOT NULL REFERENCES app_user (id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (due_on >= issued_on),
    CONSTRAINT void_is_explained CHECK (NOT is_void OR length(trim(void_reason)) > 0)
);

CREATE TABLE invoice_line (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    invoice_id       bigint        NOT NULL REFERENCES invoice (id) ON DELETE CASCADE,
    job_card_id      bigint        REFERENCES job_card (id),
    tool_checkout_id bigint        REFERENCES tool_checkout (id),
    description      text          NOT NULL,
    quantity         numeric(8,2)  NOT NULL CHECK (quantity > 0),
    unit             line_unit     NOT NULL,
    rate             numeric(10,2) NOT NULL CHECK (rate >= 0),
    amount           numeric(12,2) GENERATED ALWAYS AS (round(quantity * rate, 2)) STORED,
    CONSTRAINT one_source_per_line CHECK (num_nonnulls(job_card_id, tool_checkout_id) <= 1)
);

-- Farmers pay the khata, not a single bill: cash in the field, UPI, or after the mandi.
CREATE TABLE payment (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    farmer_id   bigint         NOT NULL REFERENCES farmer (id),
    amount      numeric(12,2)  NOT NULL CHECK (amount > 0),
    method      payment_method NOT NULL,
    reference   text,
    received_at timestamptz    NOT NULL DEFAULT now(),
    received_by bigint         NOT NULL REFERENCES app_user (id),
    CONSTRAINT upi_has_reference CHECK (method <> 'upi' OR length(trim(reference)) > 0)
);

CREATE TABLE operator_payout (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    operator_id   bigint        NOT NULL,
    operator_role user_role     NOT NULL DEFAULT 'operator' CHECK (operator_role = 'operator'),
    period_start  date          NOT NULL,
    period_end    date          NOT NULL,
    hours         numeric(7,1)  NOT NULL CHECK (hours >= 0),
    amount        numeric(10,2) NOT NULL CHECK (amount >= 0),
    paid_at       timestamptz,
    CHECK (period_end >= period_start),
    CONSTRAINT operator_payout_operator_fkey FOREIGN KEY (operator_id, operator_role) REFERENCES app_user (id, role),
    -- Nobody is paid twice for the same day.
    CONSTRAINT payout_no_overlap EXCLUDE USING gist (
        operator_id WITH =,
        daterange(period_start, period_end, '[]') WITH &&
    )
);

CREATE TABLE machine_loan (
    id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    machine_id integer       NOT NULL REFERENCES machine (id),
    lender     text          NOT NULL,
    principal  numeric(12,2) NOT NULL CHECK (principal > 0),
    emi_amount numeric(10,2) NOT NULL CHECK (emi_amount > 0),
    emi_day    smallint      NOT NULL CHECK (emi_day BETWEEN 1 AND 28),
    starts_on  date          NOT NULL,
    ends_on    date          NOT NULL,
    CHECK (ends_on > starts_on)
);

CREATE TABLE expense (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    machine_id      integer          REFERENCES machine (id),
    machine_loan_id integer          REFERENCES machine_loan (id),
    category        expense_category NOT NULL,
    amount          numeric(12,2)    NOT NULL CHECK (amount > 0),
    spent_on        date             NOT NULL,
    note            text,
    recorded_by     bigint           NOT NULL REFERENCES app_user (id),
    CONSTRAINT emi_names_the_loan CHECK (category <> 'loan_emi' OR machine_loan_id IS NOT NULL)
);

CREATE TABLE subsidy_claim (
    id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    machine_id      integer        NOT NULL REFERENCES machine (id),
    scheme_name     text           NOT NULL,
    subsidy_percent numeric(5,2)   NOT NULL CHECK (subsidy_percent > 0 AND subsidy_percent <= 100),
    eligible_cost   numeric(12,2)  NOT NULL CHECK (eligible_cost > 0),
    claim_amount    numeric(12,2)  GENERATED ALWAYS AS (round(eligible_cost * subsidy_percent / 100, 2)) STORED,
    status          subsidy_status NOT NULL DEFAULT 'draft',
    submitted_on    date,
    approved_on     date,
    received_amount numeric(12,2)  CHECK (received_amount >= 0),
    received_on     date,
    CONSTRAINT submitted_has_date CHECK (status IN ('draft', 'rejected') OR submitted_on IS NOT NULL),
    CONSTRAINT received_has_amount CHECK (status <> 'received' OR (received_amount IS NOT NULL AND received_on IS NOT NULL))
);

-- ---------------------------------------------------------------------
-- Messages: Hindi SMS and WhatsApp go to an outbox (no third-party API)
-- ---------------------------------------------------------------------
CREATE TABLE message_template (
    code     text          NOT NULL,
    language language_code NOT NULL,
    body     text          NOT NULL,
    PRIMARY KEY (code, language)
);

CREATE TABLE notification_outbox (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    channel       outbox_channel NOT NULL DEFAULT 'sms',
    to_phone      text           NOT NULL CHECK (to_phone ~ '^[6-9][0-9]{9}$'),
    template_code text           NOT NULL,
    language      language_code  NOT NULL,
    body          text           NOT NULL,   -- rendered text, as the farmer will read it
    dedupe_key    text           UNIQUE,     -- e.g. dues-reminder:farmer:42:2026-W51
    status        outbox_status  NOT NULL DEFAULT 'queued',
    created_at    timestamptz    NOT NULL DEFAULT now(),
    sent_at       timestamptz,
    FOREIGN KEY (template_code, language) REFERENCES message_template (code, language),
    CONSTRAINT sent_has_time CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

-- ---------------------------------------------------------------------
-- Trust: audit trail and read-only share links for the owner's numbers
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id  bigint      REFERENCES app_user (id),
    action    text        NOT NULL,   -- booking.queue_override, invoice.void ...
    entity    text        NOT NULL,
    entity_id bigint,
    details   jsonb,
    at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE report_share (
    token      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    report     text        NOT NULL CHECK (report IN ('owner_summary', 'dues_by_village', 'machine_profit')),
    created_by bigint      NOT NULL REFERENCES app_user (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    CHECK (expires_at > created_at)
);

-- ---------------------------------------------------------------------
-- Indexes for the screens people open all day
-- ---------------------------------------------------------------------
CREATE INDEX farmer_village_idx             ON farmer (village_id);
CREATE INDEX farmer_name_trgm_idx           ON farmer USING gin (full_name gin_trgm_ops);
CREATE INDEX field_farmer_idx               ON field (farmer_id);
CREATE INDEX booking_request_open_idx       ON booking_request (received_at) WHERE status = 'new';
CREATE INDEX booking_queue_idx              ON booking (rental_service_id, queue_priority DESC, queued_at) WHERE status = 'queued';
CREATE INDEX booking_farmer_idx             ON booking (farmer_id);
CREATE INDEX machine_schedule_booking_idx   ON machine_schedule (booking_id);
CREATE INDEX operator_schedule_booking_idx  ON operator_schedule (booking_id);
CREATE INDEX job_card_operator_idx          ON job_card (operator_id, started_at);
CREATE INDEX fuel_log_machine_idx           ON fuel_log (machine_id, filled_at);
CREATE INDEX tool_checkout_open_idx         ON tool_checkout (due_back_at) WHERE returned_at IS NULL;
CREATE INDEX tool_checkout_farmer_idx       ON tool_checkout (farmer_id);
CREATE INDEX maintenance_event_machine_idx  ON maintenance_event (machine_id, reported_at);
CREATE INDEX spare_part_movement_part_idx   ON spare_part_movement (spare_part_id);
CREATE INDEX invoice_farmer_idx             ON invoice (farmer_id);
CREATE INDEX invoice_line_invoice_idx       ON invoice_line (invoice_id);
CREATE INDEX invoice_line_job_card_idx      ON invoice_line (job_card_id);
CREATE INDEX payment_farmer_idx             ON payment (farmer_id);
CREATE INDEX expense_machine_idx            ON expense (machine_id, spent_on);
CREATE INDEX outbox_queued_idx              ON notification_outbox (created_at) WHERE status = 'queued';

-- ---------------------------------------------------------------------
-- Views: derived numbers, computed from facts, never stored twice
-- ---------------------------------------------------------------------

-- Fair queue that staff and the public screen show, with the reason for any jump.
CREATE VIEW booking_queue AS
SELECT b.id AS booking_id,
       b.rental_service_id,
       row_number() OVER (PARTITION BY b.rental_service_id
                          ORDER BY b.queue_priority DESC, b.queued_at, b.id) AS queue_position,
       b.farmer_id,
       f.village_id,
       b.preferred_date,
       b.queued_at,
       b.queue_priority,
       b.queue_override_reason
FROM booking b
JOIN farmer f ON f.id = b.farmer_id
WHERE b.status = 'queued';

-- What the bill should say, straight from the operator's record.
CREATE VIEW job_card_billable AS
SELECT jc.id AS job_card_id,
       b.id AS booking_id,
       b.farmer_id,
       rs.billing_unit,
       b.quoted_rate,
       (jc.hour_meter_end - jc.hour_meter_start) AS meter_hours,
       round(jc.downtime_minutes / 60.0, 2)      AS downtime_hours,
       CASE rs.billing_unit
           WHEN 'hour' THEN greatest(round((jc.hour_meter_end - jc.hour_meter_start) - jc.downtime_minutes / 60.0, 2), 0)
           WHEN 'acre' THEN jc.area_covered_acres
       END AS billable_quantity
FROM job_card jc
JOIN booking b         ON b.id = jc.booking_id
JOIN rental_service rs ON rs.id = b.rental_service_id
WHERE jc.farmer_confirmed_at IS NOT NULL;

-- The digital khata: what each farmer owes right now.
CREATE VIEW farmer_balance AS
SELECT f.id AS farmer_id,
       f.full_name,
       f.phone,
       f.village_id,
       coalesce(billed.total, 0)                             AS total_billed,
       coalesce(paid.total, 0)                               AS total_paid,
       coalesce(billed.total, 0) - coalesce(paid.total, 0)   AS balance_due,
       billed.oldest_due_on
FROM farmer f
LEFT JOIN (
    SELECT i.farmer_id, sum(il.amount) AS total, min(i.due_on) AS oldest_due_on
    FROM invoice i
    JOIN invoice_line il ON il.invoice_id = i.id
    WHERE NOT i.is_void
    GROUP BY i.farmer_id
) billed ON billed.farmer_id = f.id
LEFT JOIN (
    SELECT farmer_id, sum(amount) AS total
    FROM payment
    GROUP BY farmer_id
) paid ON paid.farmer_id = f.id;

CREATE VIEW dues_by_village AS
SELECT v.id AS village_id,
       v.name AS village_name,
       count(*) FILTER (WHERE fb.balance_due > 0)        AS farmers_owing,
       coalesce(sum(fb.balance_due) FILTER (WHERE fb.balance_due > 0), 0) AS amount_owed
FROM village v
LEFT JOIN farmer_balance fb ON fb.village_id = v.id
GROUP BY v.id, v.name;

-- Tool deposits: settled without argument. Late days are charged on their own.
CREATE VIEW tool_checkout_settlement AS
SELECT tc.id AS tool_checkout_id,
       tc.tool_id,
       tc.farmer_id,
       tc.due_back_at,
       tc.returned_at,
       (tc.returned_at IS NULL AND now() > tc.due_back_at) AS is_overdue_now,
       greatest(ceil(extract(epoch FROM (coalesce(tc.returned_at, now()) - tc.due_back_at)) / 86400), 0)::int AS late_days,
       greatest(ceil(extract(epoch FROM (coalesce(tc.returned_at, now()) - tc.due_back_at)) / 86400), 0) * tc.daily_rate AS late_fee,
       tc.damage_charge,
       tc.deposit_amount,
       greatest(tc.deposit_amount
                - greatest(ceil(extract(epoch FROM (coalesce(tc.returned_at, now()) - tc.due_back_at)) / 86400), 0) * tc.daily_rate
                - tc.damage_charge, 0) AS refund_due,
       greatest(greatest(ceil(extract(epoch FROM (coalesce(tc.returned_at, now()) - tc.due_back_at)) / 86400), 0) * tc.daily_rate
                + tc.damage_charge - tc.deposit_amount, 0) AS shortfall_to_khata
FROM tool_checkout tc;

-- Service due by engine hours.
CREATE VIEW machine_service_due AS
SELECT m.id AS machine_id,
       m.code,
       mt.code AS machine_type,
       m.engine_hours,
       m.last_service_engine_hours,
       mt.service_interval_hours,
       m.engine_hours - m.last_service_engine_hours                              AS hours_since_service,
       (m.engine_hours - m.last_service_engine_hours) - mt.service_interval_hours AS hours_overdue,
       (m.engine_hours - m.last_service_engine_hours) >= mt.service_interval_hours AS is_due
FROM machine m
JOIN machine_type mt ON mt.id = m.machine_type_id
WHERE mt.has_engine AND m.status <> 'retired';

CREATE VIEW spare_part_stock AS
SELECT sp.id AS spare_part_id,
       sp.part_no,
       sp.name,
       sp.machine_type_id,
       coalesce(sum(spm.quantity), 0)                    AS on_hand,
       sp.reorder_level,
       coalesce(sum(spm.quantity), 0) <= sp.reorder_level AS needs_reorder
FROM spare_part sp
LEFT JOIN spare_part_movement spm ON spm.spare_part_id = sp.id
GROUP BY sp.id;

-- Where did the diesel go? Litres filled against hours actually worked.
CREATE VIEW machine_diesel_check AS
SELECT m.id AS machine_id,
       m.code,
       date_trunc('week', fl.filled_at)::date AS week_starting,
       sum(fl.litres)                         AS litres_filled,
       max(fl.engine_hours_at_fill) - min(fl.engine_hours_at_fill) AS engine_hours_between_fills,
       round(sum(fl.litres) / nullif(max(fl.engine_hours_at_fill) - min(fl.engine_hours_at_fill), 0), 2) AS litres_per_hour
FROM fuel_log fl
JOIN machine m ON m.id = fl.machine_id
GROUP BY m.id, m.code, date_trunc('week', fl.filled_at);

-- Which machines made money? Income and running cost per machine.
CREATE VIEW machine_profit AS
SELECT m.id AS machine_id,
       m.code,
       coalesce(income.amount, 0)  AS income,
       coalesce(fuel.amount, 0)    AS diesel_cost,
       coalesce(repair.amount, 0)  AS repair_cost,
       coalesce(other.amount, 0)   AS other_cost,
       coalesce(income.amount, 0) - coalesce(fuel.amount, 0) - coalesce(repair.amount, 0) - coalesce(other.amount, 0) AS profit,
       coalesce(worked.hours, 0)   AS hours_worked
FROM machine m
LEFT JOIN (
    SELECT jc.machine_id, sum(il.amount) AS amount
    FROM invoice_line il
    JOIN invoice i   ON i.id = il.invoice_id AND NOT i.is_void
    JOIN job_card jc ON jc.id = il.job_card_id
    GROUP BY jc.machine_id
) income ON income.machine_id = m.id
LEFT JOIN (SELECT machine_id, sum(amount) AS amount FROM fuel_log GROUP BY machine_id) fuel ON fuel.machine_id = m.id
LEFT JOIN (
    SELECT me.machine_id,
           sum(me.labour_cost) + coalesce(sum(parts.cost), 0) AS amount
    FROM maintenance_event me
    LEFT JOIN (
        SELECT maintenance_event_id, sum(-quantity * unit_cost) AS cost
        FROM spare_part_movement
        WHERE kind = 'used'
        GROUP BY maintenance_event_id
    ) parts ON parts.maintenance_event_id = me.id
    GROUP BY me.machine_id
) repair ON repair.machine_id = m.id
LEFT JOIN (SELECT machine_id, sum(amount) AS amount FROM expense WHERE machine_id IS NOT NULL GROUP BY machine_id) other ON other.machine_id = m.id
LEFT JOIN (
    SELECT machine_id, sum(hour_meter_end - hour_meter_start) AS hours
    FROM job_card
    WHERE hour_meter_end IS NOT NULL
    GROUP BY machine_id
) worked ON worked.machine_id = m.id;

-- Hours each operator worked, for pay.
CREATE VIEW operator_hours AS
SELECT jc.operator_id,
       jc.started_at::date AS work_date,
       sum(jc.hour_meter_end - jc.hour_meter_start) AS meter_hours,
       sum(extract(epoch FROM (jc.ended_at - jc.started_at)) / 3600)::numeric(7,2) AS clock_hours
FROM job_card jc
WHERE jc.ended_at IS NOT NULL
GROUP BY jc.operator_id, jc.started_at::date;

COMMIT;
