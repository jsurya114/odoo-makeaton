-- =====================================================================
-- Migration 0008: several finished-field photos for one job card (issue #68).
--
-- Until now a job card kept one photo path. The operator now adds as many
-- photos as the field needs, and the farmer looks at them before confirming.
--
-- job_card.finished_field_photo_path stays: it is the first photo, and the
-- rule that a farmer can only confirm an evidenced job (confirm_needs_evidence)
-- still reads it. Every photo, the first included, is also a row here.
-- A job card holds at most 10 photos; the API enforces that when it adds one.
-- =====================================================================

CREATE TABLE job_card_photo (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_card_id bigint      NOT NULL REFERENCES job_card (id),
    photo_path  text        NOT NULL UNIQUE CHECK (length(trim(photo_path)) > 0),
    taken_at    timestamptz NOT NULL DEFAULT now(),
    uploaded_by bigint      NOT NULL REFERENCES app_user (id)
);

CREATE INDEX job_card_photo_card_idx ON job_card_photo (job_card_id, id);

-- The photo each existing job card already has becomes its first row.
INSERT INTO job_card_photo (job_card_id, photo_path, taken_at, uploaded_by)
SELECT id, finished_field_photo_path, coalesce(ended_at, started_at), operator_id
FROM job_card
WHERE finished_field_photo_path IS NOT NULL;
