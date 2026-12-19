# J-018: The engine meter follows hours worked

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `fix/meter-progress` → `develop`; fixes a finding from the security review of PR #28
- Summary: Migration `0003` set the meter to the larger of its value and a card's end reading, and removed a block from the planned hours once any closed card existed. A card with a start reading far below the meter (start 0, end 3) removed the booked hours without moving the meter, so a machine got free hours. Migration `0004` makes a closed card add the hours it worked (end minus start) to the meter, and makes a block's planned hours shrink only by the hours already worked, never below zero.
- Decisions: Progress-based, not reading-based, so the result no longer depends on the typed start reading, and cards synced late or out of order give the same total. Corrections add only the difference. The start-reading trigger from `0003` is dropped because it could refuse a legitimate out-of-order card and is no longer needed. `0003` is never edited, since it is merged. Number `0004` is also what issue #4's migration would use, so that one becomes `0005`.
- Database and migrations: New `0004_meter_progress.sql` (replaces two functions and one trigger, drops one trigger and function). Regenerated the data dictionary and the Kysely types.
- Checks and results: 37 of 37 checks pass on 0001 to 0004. The old start-ahead check is replaced by a check that a fake start (0 to 3) moves the meter by exactly 3.
- Follow-ups: Tell Manoj to number the issue #4 migration `0005`.
