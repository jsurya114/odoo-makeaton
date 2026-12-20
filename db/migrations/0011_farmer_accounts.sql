-- =====================================================================
-- Migration 0011: farmers sign in to their own portal (issue #80).
--
-- A farmer books a machine and confirms the finished work on their own
-- phone. A login (app_user) and a customer (farmer) stay separate rows,
-- because most farmers only ever call; farmer_account joins the two.
--
-- The database holds the rules that keep one farmer out of another's khata:
--   only a user with the farmer role can be linked, and only to one farmer;
--   a farmer has at most one login.
-- =====================================================================

-- Runs on its own, outside a transaction: a new enum value cannot be used in the transaction that adds it.
ALTER TYPE user_role ADD VALUE 'farmer';

CREATE TABLE farmer_account (
    user_id    bigint      PRIMARY KEY,
    user_role  user_role   NOT NULL DEFAULT 'farmer' CHECK (user_role = 'farmer'),
    farmer_id  bigint      NOT NULL REFERENCES farmer (id),
    -- The office user who gave the login; null when the farmer signed up by themselves.
    granted_by bigint      REFERENCES app_user (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT farmer_account_one_login_per_farmer UNIQUE (farmer_id),
    CONSTRAINT farmer_account_user_fkey FOREIGN KEY (user_id, user_role) REFERENCES app_user (id, role)
);
