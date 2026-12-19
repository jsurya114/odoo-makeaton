# J-037: Cancel, reschedule, operator leave and breakdown reassignment

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/reschedule-cancel-breakdown` → `develop` (stacked on `feat/booking-engine`, PR #38); issue #10
- Summary: Added `POST /api/bookings/:id/cancel`, `POST /api/bookings/:id/reschedule`, `POST /api/operators/:id/leave` and `POST /api/machines/:id/breakdown`. Extracted `placeBookingInSlot` from the booking service so a new booking and a moved booking use the same placement rules.
- Decisions:
  - **Nothing is deleted.** A cancelled booking frees its blocks through the existing database trigger; a rescheduled booking marks its old blocks cancelled and books new ones. The reason and the staff member go to `audit_log`.
  - **A failed reschedule changes nothing.** The old blocks are freed inside the transaction first so the booking's own slot does not count against the new one; if the new slot is refused the transaction rolls back and the old slot is still booked (tested).
  - **A job that has started cannot be cancelled or moved** (status `in_progress` or a job card exists). This is also what keeps the planned-hours sum from migration `0004` honest: its known limit was a worked block being cancelled while other blocks stay.
  - **Leave refuses, or hands over.** Adding leave over booked jobs lists the bookings and refuses; with `reassign: true` each job goes to the first other free operator, and if any job has nobody the whole leave is not saved.
  - **Breakdown order matters.** The broken machine's job blocks are moved or released first, then the breakdown block goes in, because the machine can never hold both. Each replacement is tried inside a savepoint, so a machine the database refuses (for example it would pass its service) just means the next candidate is tried. A job with no replacement is released completely and goes back to `queued`, which keeps its original `queued_at` and so its place in the fair queue. Staff get its farmer's name and phone to call.
  - **Messages go through the outbox.** The farmer's SMS is queued from the stored template in the farmer's language, with a dedupe key so a repeat request cannot send twice. Sending is issue #12, so a slow SMS service can never block a booking change. A job moved to another machine keeps its travel minutes.
  - Cancellation fee for rain: none, as the issue says, until the owner decides a rule.
- Database and migrations: None.
- Checks and results: the booking integration suite is now 23 tests against a real PostgreSQL 15 database and passes on repeated runs: cancel needs a reason, frees the slot and records who and why; reschedule keeps history and queues a rendered message; a refused reschedule keeps the old slot; a queued booking can be placed; leave is refused over jobs, hands them over on request, and is not saved when nobody can take them; a breakdown moves the jobs, sends the texts and blocks the machine; with no spare tractor the job goes back in the queue and is listed; a machine in the middle of a job is refused. 74 shared and 42 API tests pass in CI mode.
- Follow-ups: Demo scene 6 needs the booking board screen (issue #9) to show it. The SMS sender (issue #12) reads `notification_outbox`. A reschedule that keeps travel from the old machine is approximate when the replacement machine comes from a different village. Operators cannot report a breakdown themselves yet; the workshop screen (issue #5) will call this route.

## Update: merged with the reviewed booking engine

Merged the review fixes of PR #38 (travel to the field village, operator window from departure, paged queue, even operator load). Reschedule now also uses the field village. The integration suite is 26 tests.

## Update: security review of the breakdown move

The affected-jobs query took every booking that was not cancelled, so a completed booking in the repair window could have been put back in the queue. It now takes only `scheduled` bookings with no job card. A finished job leaves its block on the machine calendar, so reporting a breakdown over those hours is refused with 409 and rolls back (test added). A breakdown reported after the fact is still allowed for jobs that never started.

## Update: review by Jayasoorya (PR #47)

- **Farmer told of the new operator:** handing a job to another operator on leave now queues a fresh `booking_confirmed` text for each reassigned booking, naming the new operator and phone. The message's dedupe key now includes the operator id, because the old key (booking and start time) would have dropped the second text as a repeat. A test checks the outbox row carries the new operator's name and phone.
- **Fair hand-over:** the replacement operator is chosen by fewest booked job hours that week, then by id, the same rule as booking (`weekLoad`).
- **Header corrected:** `changes.service.ts` claimed the farmer is told by SMS on cancel. A reschedule queues a text; a cancel does not, because staff phone the farmer with the reason. The comment now says so.
- **Left for later:** a booking with two blocks on the broken machine where only the first finds a replacement gets a "moved" text and then goes back to the queue (the text should wait until all blocks are placed); a moved block keeps the travel time worked out for the broken machine's position, not the replacement's.
