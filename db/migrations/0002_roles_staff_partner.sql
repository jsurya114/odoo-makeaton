-- Issue #25: staff replaces office; partners have no permissions assigned yet.
-- Retain mechanic identities for audit history, but disable their logins.
BEGIN;

ALTER TABLE maintenance_event ADD COLUMN mechanic_contact text;
UPDATE maintenance_event AS event
SET mechanic_contact = person.full_name || ' (' || person.phone || ')'
FROM app_user AS person
WHERE person.id = event.mechanic_id;
ALTER TABLE maintenance_event DROP COLUMN mechanic_id;

UPDATE app_user SET is_active = false WHERE role = 'mechanic';

-- Composite foreign keys, checks and typed defaults depend on the old enum.
ALTER TABLE operator_schedule
    DROP CONSTRAINT operator_schedule_operator_fkey,
    DROP CONSTRAINT operator_schedule_operator_role_check,
    ALTER COLUMN operator_role DROP DEFAULT;
ALTER TABLE job_card
    DROP CONSTRAINT job_card_operator_fkey,
    DROP CONSTRAINT job_card_operator_role_check,
    ALTER COLUMN operator_role DROP DEFAULT;
ALTER TABLE operator_payout
    DROP CONSTRAINT operator_payout_operator_fkey,
    DROP CONSTRAINT operator_payout_operator_role_check,
    ALTER COLUMN operator_role DROP DEFAULT;
ALTER TABLE app_user
    DROP CONSTRAINT operator_has_wage,
    DROP CONSTRAINT app_user_id_role_key;

ALTER TYPE user_role RENAME TO user_role_old;
CREATE TYPE user_role AS ENUM ('owner', 'staff', 'operator', 'partner');
ALTER TABLE app_user ALTER COLUMN role TYPE user_role USING (
    CASE role::text WHEN 'office' THEN 'staff' WHEN 'mechanic' THEN 'staff'
    ELSE role::text END
)::user_role;
ALTER TABLE operator_schedule ALTER COLUMN operator_role TYPE user_role USING operator_role::text::user_role;
ALTER TABLE job_card ALTER COLUMN operator_role TYPE user_role USING operator_role::text::user_role;
ALTER TABLE operator_payout ALTER COLUMN operator_role TYPE user_role USING operator_role::text::user_role;

ALTER TABLE app_user
    ADD CONSTRAINT operator_has_wage CHECK (role <> 'operator' OR hourly_wage IS NOT NULL),
    ADD CONSTRAINT app_user_id_role_key UNIQUE (id, role);
ALTER TABLE operator_schedule
    ALTER COLUMN operator_role SET DEFAULT 'operator',
    ADD CONSTRAINT operator_schedule_operator_role_check CHECK (operator_role = 'operator'),
    ADD CONSTRAINT operator_schedule_operator_fkey FOREIGN KEY (operator_id, operator_role) REFERENCES app_user (id, role);
ALTER TABLE job_card
    ALTER COLUMN operator_role SET DEFAULT 'operator',
    ADD CONSTRAINT job_card_operator_role_check CHECK (operator_role = 'operator'),
    ADD CONSTRAINT job_card_operator_fkey FOREIGN KEY (operator_id, operator_role) REFERENCES app_user (id, role);
ALTER TABLE operator_payout
    ALTER COLUMN operator_role SET DEFAULT 'operator',
    ADD CONSTRAINT operator_payout_operator_role_check CHECK (operator_role = 'operator'),
    ADD CONSTRAINT operator_payout_operator_fkey FOREIGN KEY (operator_id, operator_role) REFERENCES app_user (id, role);

-- RESTRICT is deliberate: fail rather than silently dropping any missed dependency.
DROP TYPE user_role_old;
COMMIT;
