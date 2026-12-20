-- =====================================================================
-- Migration 0012: a farmer reports a UPI payment (issue #80).
--
-- After a bill the farmer pays by UPI and sends the amount and reference.
-- That is only a claim: it stays here, pending, until the owner or staff
-- find the money and accept it, or reject it with a reason. Accepting adds
-- one ordinary payment row, so farmer_balance (which reads payment and never
-- this table) changes only then.
--
-- One UPI reference is one transfer of money, so it is counted once:
-- never twice among claims, and never twice among UPI payments.
-- =====================================================================

CREATE TYPE payment_claim_status AS ENUM ('pending', 'accepted', 'rejected');

CREATE TABLE payment_claim (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    farmer_id     bigint               NOT NULL REFERENCES farmer (id),
    amount        numeric(12,2)        NOT NULL CHECK (amount > 0),
    -- Stored in capitals without spaces, so the same reference typed two ways is still the same.
    reference     text                 NOT NULL CHECK (reference ~ '^[A-Z0-9]{6,35}$'),
    status        payment_claim_status NOT NULL DEFAULT 'pending',
    submitted_at  timestamptz          NOT NULL DEFAULT now(),
    reviewed_by   bigint               REFERENCES app_user (id),
    reviewed_at   timestamptz,
    reject_reason text,
    payment_id    bigint               UNIQUE REFERENCES payment (id),
    -- A rejected reference stays used too: the office records a wrongly typed amount as a payment itself.
    CONSTRAINT payment_claim_reference_key UNIQUE (reference),
    CONSTRAINT claim_review_names_reviewer CHECK (
        (status = 'pending') = (reviewed_by IS NULL) AND (status = 'pending') = (reviewed_at IS NULL)
    ),
    CONSTRAINT accepted_claim_has_payment CHECK ((status = 'accepted') = (payment_id IS NOT NULL)),
    CONSTRAINT claim_rejection_is_explained CHECK (
        (status = 'rejected') = (reject_reason IS NOT NULL AND length(trim(reject_reason)) > 0)
    )
);

CREATE INDEX payment_claim_farmer_idx ON payment_claim (farmer_id, id DESC);
CREATE INDEX payment_claim_status_idx ON payment_claim (status, id);

-- The office types references too; spaces and small letters do not make a new transfer.
CREATE UNIQUE INDEX payment_upi_reference_key
    ON payment (upper(regexp_replace(reference, '\s', '', 'g')))
    WHERE method = 'upi';
