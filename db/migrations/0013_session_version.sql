-- =====================================================================
-- Migration 0013: end old sessions and check new sign-ups (issue #80).
--
-- A session is a signed cookie that lasts 12 hours. It now carries the
-- user's session_version, and the API accepts it only while the two are
-- equal. Raising the version with a new PIN ends every session signed
-- before it, so whoever used the old PIN is out at once.
--
-- A farmer who signs up gets a closed login (is_active = false). It opens
-- when the office has called the number and given a PIN: granted_by then
-- names who did that.
-- =====================================================================

ALTER TABLE app_user
    ADD COLUMN session_version integer NOT NULL DEFAULT 1 CHECK (session_version > 0);

-- A login made by an earlier sign-up was never checked either.
UPDATE app_user SET is_active = false
WHERE id IN (SELECT user_id FROM farmer_account WHERE granted_by IS NULL);

-- The office's list of sign-ups to call.
CREATE INDEX farmer_account_waiting_idx ON farmer_account (farmer_id) WHERE granted_by IS NULL;
