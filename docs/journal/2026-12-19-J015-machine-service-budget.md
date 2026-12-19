# J-015: Service-hours budget and travel time on the machine calendar

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/machine-service-budget` → `develop`; PR pending
- Summary: Added migration 0003 so a machine cannot be booked past its service interval, counting hours already booked; put travel inside every calendar block; made job cards move the engine meter forward and logged services reset the budget; added engine hours per acre for per-acre services. Added 19 checks and documented the objects in `docs/data-model.md`.
- Decisions: The budget is a trigger, not service code, because two simultaneous bookings would both pass a check in code. The trigger locks the machine row (`FOR UPDATE`) before summing, so a second booking waits and then sees the first. Planned engine time is the block's length minus travel; once a job card has an end reading, the meter counts instead. A job that overruns is never stopped: the overrun makes the machine due and blocks its next job. Errors use `23514` with constraint name `machine_within_service_hours`, so the API maps them like any check.
- Database and migrations: New migration `0003_machine_service_budget.sql` (one check constraint, one column with two checks, three functions, one view, three triggers). New seed `0003_engine_hours_per_acre.sql` with assumed rates. No data migration needed: existing `travel_minutes` default 0 satisfies the new check.
- Checks and results: Fresh database with both migrations and seeds: 36 of 36 checks pass (17 original + 19 for this migration). Concurrency test with two real sessions on TR-06 (5 h left, two 3 h jobs): the second session waited about 2 s for the lock, then was refused with "TR-06 has 2 h left before its service; this job needs 3 h". Scratch database dropped.
- Follow-ups: The booking service writes the operator block with the machine block's departure time. The error handler maps `machine_within_service_hours` to a `409` naming the machine. The board shows `machine_service_budget.hours_left`. Confirm the hours-per-acre figures with the owner.

## Update: security review fixes

- Fixed: the budget trigger now fires on every update (moving a block to another booking is checked); a block stops counting only when a closed job card overlaps its own time; hours are compared unrounded.
- Added: a scheduled service is accepted only with a reading between the last service and the meter and a service block on the calendar, so a made-up entry cannot reset a machine's budget. Cancelling a booking now cancels its machine and operator blocks.
- Checks: 34 of 34 pass; the two-session race test still refuses the second booking.
- Coordination: issues #4 and #25 also plan schema changes (roles, minimum charge, dispute). This migration is now `0003` (renumbered after the roles migration `0002` merged); those must be numbered `0003` onward and rebased on it. Removing the `mechanic` role must update the test user in `check_constraints.sql`.

## Update: merged with the roles migration

- Cause of the conflict: issue #25's roles migration also used the number `0002` and journal `J011`, and merged first. Renumbered this migration to `0003`, the seed to `0003`, and the journal entry to `J015`. Kept both versions of `check_constraints.sql`: develop's staff users and removal of the output silencing, plus these checks without the closing `\o`.
- Result: 0001, 0002 and 0003 apply in order; all checks pass.

## Update: review of PR #28

- Added `meter_within_elapsed_time` on `job_card`: a mistyped end reading (12450 for 1245) would have moved the machine's meter, which never goes back, and locked it for good. An end reading now needs an end time and may exceed the elapsed time by at most 0.5 h. Two new checks prove it (a 12450 reading and a reading with no end time are refused). The check also covers corrections, because it applies to updates.
- Result: 37 of 37 checks pass on 0001 to 0003 (17 original + 20 for this migration).
- Coordination: issue #25 (roles) is done; issue #4 follows as `0004` onward.
- Assumptions for the owner: the seed engine hours per acre (seed drill 1.0, harvester 0.5, straw reaper 1.0) are marked `ASSUMPTION` in `db/seeds/0003_engine_hours_per_acre.sql`.
- Security review: `meter_within_elapsed_time` bounds how far a job advances the meter but not where it starts (start 12000, end 12003 passed). Added trigger `job_card_start_matches_machine`: the start reading may not exceed the machine's meter by more than 1 h. One more check proves it.
