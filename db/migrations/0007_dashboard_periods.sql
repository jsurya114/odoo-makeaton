-- =====================================================================
-- Migration 0007: the owner dashboard's numbers for a range of days (issue #6).
--
-- machine_profit gives each machine's income, running cost and profit over
-- all time. The owner also asks "how did today go", "this week", "this
-- season", so this function gives the same numbers between two dates.
-- It also gives the hours each machine was booked for, so a rotavator or a
-- seed drill (no meter of its own) shows its use, and an idle machine has 0.
--
-- Days are calendar days in India. Each amount falls on one day:
--   income       the day the billed job ended, so a week shows the work done
--                that week even when it was billed later (void bills left out)
--   diesel       when it was filled
--   repairs      when the breakdown or service was reported, with the parts it used
--   other costs  the expense's date
--   meter hours  when the job ended
--   booked hours when the job block starts (travel left out)
-- Over all days, the money and meter hours equal machine_profit's
-- (db/checks/check_constraints.sql proves it).
-- =====================================================================

CREATE FUNCTION machine_profit_between(from_on date, until_on date)
RETURNS TABLE (
    machine_id   integer,
    code         text,
    income       numeric,
    diesel_cost  numeric,
    repair_cost  numeric,
    other_cost   numeric,
    profit       numeric,
    hours_worked numeric,
    booked_hours numeric,
    jobs         integer
)
LANGUAGE sql STABLE AS $$
    SELECT m.id,
           m.code,
           coalesce(income.amount, 0),
           coalesce(fuel.amount, 0),
           coalesce(repair.amount, 0),
           coalesce(other.amount, 0),
           coalesce(income.amount, 0) - coalesce(fuel.amount, 0) - coalesce(repair.amount, 0) - coalesce(other.amount, 0),
           coalesce(worked.hours, 0),
           round(coalesce(booked.hours, 0), 1),
           coalesce(booked.jobs, 0)::integer
    FROM machine m
    LEFT JOIN (
        SELECT jc.machine_id, sum(il.amount) AS amount
        FROM invoice_line il
        JOIN invoice i   ON i.id = il.invoice_id AND NOT i.is_void
        JOIN job_card jc ON jc.id = il.job_card_id
        WHERE (coalesce(jc.ended_at, jc.started_at) AT TIME ZONE 'Asia/Kolkata')::date BETWEEN from_on AND until_on
        GROUP BY jc.machine_id
    ) income ON income.machine_id = m.id
    LEFT JOIN (
        SELECT f.machine_id, sum(f.amount) AS amount
        FROM fuel_log f
        WHERE (f.filled_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN from_on AND until_on
        GROUP BY f.machine_id
    ) fuel ON fuel.machine_id = m.id
    LEFT JOIN (
        SELECT me.machine_id, sum(me.labour_cost) + coalesce(sum(parts.cost), 0) AS amount
        FROM maintenance_event me
        LEFT JOIN (
            SELECT maintenance_event_id, sum(-quantity * unit_cost) AS cost
            FROM spare_part_movement
            WHERE kind = 'used'
            GROUP BY maintenance_event_id
        ) parts ON parts.maintenance_event_id = me.id
        WHERE (me.reported_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN from_on AND until_on
        GROUP BY me.machine_id
    ) repair ON repair.machine_id = m.id
    LEFT JOIN (
        SELECT e.machine_id, sum(e.amount) AS amount
        FROM expense e
        WHERE e.machine_id IS NOT NULL AND e.spent_on BETWEEN from_on AND until_on
        GROUP BY e.machine_id
    ) other ON other.machine_id = m.id
    LEFT JOIN (
        SELECT jc.machine_id, sum(jc.hour_meter_end - jc.hour_meter_start) AS hours
        FROM job_card jc
        WHERE jc.hour_meter_end IS NOT NULL
          AND (coalesce(jc.ended_at, jc.started_at) AT TIME ZONE 'Asia/Kolkata')::date BETWEEN from_on AND until_on
        GROUP BY jc.machine_id
    ) worked ON worked.machine_id = m.id
    LEFT JOIN (
        SELECT ms.machine_id,
               sum(schedule_work_hours(ms.starts_at, ms.ends_at, ms.travel_minutes)) AS hours,
               count(*) AS jobs
        FROM machine_schedule ms
        WHERE ms.kind = 'job' AND NOT ms.is_cancelled
          AND (ms.starts_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN from_on AND until_on
        GROUP BY ms.machine_id
    ) booked ON booked.machine_id = m.id;
$$;

COMMENT ON FUNCTION machine_profit_between(date, date) IS
    'machine_profit between two Indian calendar days (both included), with booked hours and jobs. Over all days it matches machine_profit.';
