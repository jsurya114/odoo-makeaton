# J-083: The end meter reading is no longer judged against the clock

- Date: 20 December 2026
- Contributor/agent: Jayasurya with Claude Code (AI-assisted)
- Branch / issue / PR: `fix/meter-reading-not-time`
- Summary:
  - An operator who finished a job with the end time set to the hours allocated got an error ("not possible for the time worked") even though the meter reading was right. The check compared the meter hours with the clock time, but the machine's own meter is the true reading and the times are only as good as when they were entered.
  - The end reading is now only refused when it is more than 100 hours above the start, which still catches a typing slip such as 12450 for 1245.
- Decisions: The limit does not use the clock at all, so late logging, an end time set to the allocated hours, or an offline job synced later can no longer be refused for a correct reading. 100 hours is far above any real job on one booking and far below a slipped digit. An end reading still needs an end time.
- Database and migrations: `0017_meter_span_not_clock.sql` drops `meter_within_elapsed_time` and adds `meter_job_span`; two new check cases (116 pass).
- Checks and results: database checks pass; the error text for the new constraint is mapped and tested.
- Follow-ups: This branch includes the changes of PR #102; merge that first.
