# J-083: The end meter reading is judged by the work, with room, not the exact clock

- Date: 20 December 2026
- Contributor/agent: Jayasurya with Claude Code (AI-assisted)
- Branch / issue / PR: `fix/meter-reading-not-time`
- Summary:
  - An operator who finished a job with the end time set to the hours allocated got an error ("not possible for the time worked") even though the meter reading was right: the check compared the meter hours with the clock time to within half an hour, but the machine's own meter is the true reading and the times are only as good as when they were entered.
  - The end reading may now add up to 1.5 times the larger of the clock time and the hours booked for the machine, plus one hour (a 3-hour job reads up to 5.5, a 2-hour job 4). A slipped digit, even on a short job (99 meter hours in 2), is still refused with a message.
- Decisions: The first version of this change allowed any reading up to 100 hours above the start, which let a short job pass a typo that then moved the meter and the bill; review rightly refused that, so the limit stays tied to the work. A true reading beyond the limit is not accepted silently: the office corrects the job card. A reviewed exception (a staff-approved large reading with its own audit entry) is the next step and is not part of this change.
- Database and migrations: `0017_meter_span_not_clock.sql` replaces the check `meter_within_elapsed_time` with the trigger `job_card_meter_span` (same constraint name in the error), and adds the trigger `job_card_start_not_far_below`: a start reading more than 50 hours below the machine record is refused, so a card cannot free planned hours the record never counted. Check cases added (116 pass).
- Checks and results: database checks pass; the error text for the constraint is mapped and tested.
- Follow-ups: Staff-reviewed exception for a true reading above the limit. This branch includes the changes of PR #102; merge that first.
