# J-018: The engine meter follows hours worked

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `fix/meter-progress` → `develop`; fixes a finding from the security review of PR #28
- Summary: Migration `0003` set the meter to the larger of its value and a card's end reading, and removed a block from the planned hours once any closed card existed. A card with a start reading far below the meter (start 0, end 3) removed the booked hours without moving the meter, so a machine got free hours. Migration `0004` makes a closed card add the hours it worked (end minus start) to the meter, and makes a block's planned hours shrink only by the hours already worked, never below zero.
- Decisions: Progress-based, not reading-based, so the result no longer depends on the typed start reading, and cards synced late or out of order give the same total. Corrections add only the difference. The start-reading trigger from `0003` is dropped because it could refuse a legitimate out-of-order card and is no longer needed. `0003` is never edited, since it is merged. Number `0004` is also what issue #4's migration would use, so that one becomes `0005`.
- Database and migrations: New `0004_meter_progress.sql` (replaces two functions and one trigger, drops one trigger and function). Regenerated the data dictionary and the Kysely types.
- Checks and results: 42 of 42 checks pass on 0001 to 0004. The old start-ahead check is replaced by a check that a fake start (0 to 3) moves the meter by exactly 3.
- Follow-ups: Tell Manoj to number the issue #4 migration `0005`.

## Update: security review of 0004

The first `0004` still had three gaps, all fixed in the same migration (it is not merged yet).

- **Worked hours were taken off every block.** A booking split into blocks on one machine had the card's hours subtracted from each block, hiding more than was worked. Planned hours are now summed per booking and machine, the worked hours are taken off once, and the result is never below zero. A new check books two 3-hour blocks, works 3 hours, and expects 3 planned.
- **Corrections on old cards.** Subtracting `OLD.end - OLD.start` on a correction was wrong for cards counted by the `0003` rule (the larger of meter and reading). Every card now stores `counted_engine_hours`, the hours it has added; the meter moves only by changes to that number. Cards closed before this migration are backfilled with their end minus start, on the basis that `0003` already raised the meter to their end reading.
- **Other paths.** A change of machine moves the hours from the old machine to the new one, clearing the end reading takes them off, and deleting a card takes them off (new `AFTER DELETE` trigger). The trigger now runs on every insert and on updates of the meter columns, machine and the counted column, and always rewrites the counted column itself, so editing it by hand changes nothing. Two new checks cover a correction down and a deletion.
- **Known limit:** when a block that already has worked hours is moved, the moved block counts in full while the worked hours come off the other blocks, so the total can be overstated and the database may refuse a booking that would have fitted. That errs on the safe side and is left for the reschedule work (issue #10).

## Update: second security review of 0004

- **Backfill from end minus start (fixed):** reading the old cards back as end minus start could not be right for cards counted by the `0003` rule, so cards closed before `0004` are now frozen at 0 counted hours. A later correction to one can only add hours, so a mistake can only make a machine look more worked. No environment has job cards yet, so this changes nothing today.
- **Lowering the meter by correction or deletion (fixed):** job cards are operational history (engineering standards: history is cancelled, never deleted). A card that has added hours can no longer be deleted (`job_card_history_kept`), and a card the farmer has confirmed can no longer have its hours lowered or moved to another machine (`job_card_confirmed_hours_kept`). Until the farmer confirms, an operator or staff member can still correct a wrong reading, bounded by the elapsed-time check; the correction path with a reason in `audit_log` belongs to the job-cards module (issue #13).
- **Worked hours when a worked block is cancelled (acknowledged):** hours are taken off the live blocks of a booking and machine. If the block a card was worked on is later cancelled while other live blocks remain, those hours come off the wrong block and the booked total is understated. That only happens by rescheduling or cancelling a block after the job was worked. The reschedule work (issue #10) refuses to move or cancel a block whose booking already has a job card, so the database state cannot arise through the API. Tying each card to its block with a `machine_schedule_id` would remove the case entirely and is a candidate for the job-cards module.
- Checks: 41 of 41, including the lowered-confirmed-card and delete cases. The test for blocks split across one booking now creates its own booking.

## Update: third security review of 0004

- **Moving a card to another booking (fixed):** planned hours are worked out per booking and machine, so changing `booking_id` on a card could shift its hours onto a different booking. The trigger now also fires on `booking_id`, and a card that has added hours or that the farmer has confirmed cannot move to another booking (`job_card_booking_kept`). One new check; 42 of 42 pass.
