-- =====================================================================
-- Migration 0018: one row for each sign-in, so a refresh token can be
-- rotated and taken back.
--
-- A refresh token names its session and carries a one-time id. Every refresh
-- swaps that id for a new one, so a copied token works once at most, and
-- presenting an id that was already swapped ends the whole session. Logging
-- out ends the session too. The table keeps only a SHA-256 of the current
-- id and of the ones swapped out just now, never the id itself. Those stay
-- valid for two minutes after the swap, because two open tabs can refresh at
-- the same moment and a phone can lose the answer to a refresh; presenting
-- one of them again just gives a fresh id. After that, an old id ends the
-- session. A session also stops being refreshable 30 days after it began,
-- however often it was refreshed.
-- =====================================================================

CREATE TABLE login_session (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       bigint      NOT NULL REFERENCES app_user (id),
    -- SHA-256 (hex) of the refresh token id that may be used next.
    token_hash    text        NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    -- The ids swapped out since the last normal refresh, and when that was.
    previous_hashes text[]    NOT NULL DEFAULT '{}'
                              CHECK (array_to_string(previous_hashes, '') ~ '^([0-9a-f]{64})*$'
                                     AND cardinality(previous_hashes) <= 8),
    rotated_at    timestamptz,
    signed_in_at  timestamptz NOT NULL DEFAULT now(),
    revoked_at    timestamptz,
    CONSTRAINT login_session_previous_has_time CHECK ((cardinality(previous_hashes) = 0) = (rotated_at IS NULL))
);

CREATE INDEX login_session_signed_in_idx ON login_session (signed_in_at);
CREATE INDEX login_session_user_idx ON login_session (user_id);
