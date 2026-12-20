-- =====================================================================
-- Migration 0014: inspect a tool both ways, and record the deposit money (issue #89).
--
-- When a tool goes out, staff take its deposit (₹1000 for small tools) and
-- check it item by item. When it comes back they check the same items again.
-- Late days and damage come out of the deposit (tool_checkout_settlement,
-- unchanged), and the rest is handed back. This records how the deposit was
-- paid and how the refund was given, so the cash drawer can be reconciled.
--
-- The checklist is one row per item per stage. Its items are fixed here, so
-- the desk and every report name them the same way.
-- =====================================================================

BEGIN;

CREATE TYPE inspection_stage AS ENUM ('out', 'in');
CREATE TYPE tool_check_item  AS ENUM ('body', 'blade_nozzle', 'tank_hose', 'accessories', 'clean');

ALTER TABLE tool_checkout
    ADD COLUMN deposit_method    payment_method,
    ADD COLUMN deposit_reference text,
    ADD COLUMN refund_method     payment_method,
    ADD COLUMN refund_reference  text;

-- Rows made before this migration were paid and refunded in cash.
UPDATE tool_checkout SET deposit_method = 'cash' WHERE deposit_amount > 0;
UPDATE tool_checkout SET refund_method = 'cash' WHERE deposit_refunded > 0;

ALTER TABLE tool_checkout
    -- A deposit is taken exactly when there is one to take.
    ADD CONSTRAINT deposit_is_paid CHECK ((deposit_amount > 0) = (deposit_method IS NOT NULL)),
    ADD CONSTRAINT deposit_upi_has_reference CHECK (
        deposit_method IS DISTINCT FROM 'upi'
        OR (deposit_reference IS NOT NULL AND length(trim(deposit_reference)) > 0)
    ),
    -- A refund is handed back exactly when one is owed.
    ADD CONSTRAINT refund_is_handed_back CHECK ((coalesce(deposit_refunded, 0) > 0) = (refund_method IS NOT NULL)),
    ADD CONSTRAINT refund_upi_has_reference CHECK (
        refund_method IS DISTINCT FROM 'upi'
        OR (refund_reference IS NOT NULL AND length(trim(refund_reference)) > 0)
    );

-- What staff saw on each item, when the tool went out and when it came back.
CREATE TABLE tool_inspection (
    tool_checkout_id bigint           NOT NULL REFERENCES tool_checkout (id) ON DELETE CASCADE,
    stage            inspection_stage NOT NULL,
    item             tool_check_item  NOT NULL,
    is_ok            boolean          NOT NULL,
    note             text             CHECK (note IS NULL OR length(note) <= 200),
    PRIMARY KEY (tool_checkout_id, stage, item),
    CONSTRAINT problem_is_explained CHECK (is_ok OR (note IS NOT NULL AND length(trim(note)) > 0))
);

COMMENT ON TABLE tool_inspection IS 'One checklist item seen when a tool went out (stage out) or came back (stage in).';

COMMIT;
