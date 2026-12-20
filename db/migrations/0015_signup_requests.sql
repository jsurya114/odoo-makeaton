-- =====================================================================
-- Migration 0015: staff and operators ask for an account on the sign-up page.
--
-- Anyone can type a phone number, so a staff or operator sign-up must not
-- give access by itself, and it must not carry a password: whoever sent the
-- request may not own that phone. It saves who is asking and nothing else; no
-- app_user row exists until the owner approves. The owner checks the person
-- by calling the number, and sets a password when approving, which they give
-- on that call. For an operator the owner also sets the hourly wage, which
-- the database requires. Rejecting needs a reason. A review is final, like a
-- partner's equipment listing.
-- Farmers and partners keep signing up directly (migrations 0010 and 0011):
-- what they can reach never includes the business's own data.
-- =====================================================================

CREATE TYPE signup_status AS ENUM ('pending', 'approved', 'rejected');

CREATE TABLE signup_request (
    id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name     text          NOT NULL CHECK (length(trim(full_name)) > 0),
    phone         text          NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'),
    -- Only the roles that work for the business. Owner, partner and farmer never come through here.
    role          user_role     NOT NULL CHECK (role IN ('staff', 'operator')),
    status        signup_status NOT NULL DEFAULT 'pending',
    -- Set by the owner when approving an operator (app_user needs it for an operator).
    hourly_wage   numeric(8,2)  CHECK (hourly_wage >= 0),
    reviewed_by   bigint        REFERENCES app_user (id),
    reviewed_at   timestamptz,
    reject_reason text,
    -- The account an approval created.
    user_id       bigint        UNIQUE REFERENCES app_user (id),
    created_at    timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT signup_review_names_reviewer CHECK ((status = 'pending') = (reviewed_by IS NULL AND reviewed_at IS NULL)),
    CONSTRAINT signup_approval_creates_user CHECK ((status = 'approved') = (user_id IS NOT NULL)),
    CONSTRAINT signup_operator_approval_has_wage CHECK (status <> 'approved' OR role <> 'operator' OR hourly_wage IS NOT NULL),
    CONSTRAINT signup_rejection_is_explained CHECK (
        (status = 'rejected') = (reject_reason IS NOT NULL AND length(trim(reject_reason)) > 0)
    )
);

-- One waiting request per phone, so repeated sign-ups cannot pile up.
CREATE UNIQUE INDEX signup_request_one_pending_per_phone ON signup_request (phone) WHERE status = 'pending';
CREATE INDEX signup_request_status_idx ON signup_request (status, created_at);

-- A review is final: a decided request cannot change, and a waiting one can only be decided, not edited.
CREATE FUNCTION signup_request_review_is_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'A sign-up request that was decided cannot change' USING ERRCODE = '23514';
    END IF;
    IF NEW.full_name <> OLD.full_name OR NEW.phone <> OLD.phone OR NEW.role <> OLD.role THEN
        RAISE EXCEPTION 'A sign-up request cannot be edited, only decided' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER signup_request_review_is_final BEFORE UPDATE ON signup_request
    FOR EACH ROW EXECUTE FUNCTION signup_request_review_is_final();
