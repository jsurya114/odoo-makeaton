# J-020: Availability, booking engine and fair queue

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/booking-engine` → `develop` (stacked on `feat/api-login-events`, PR #37); issue #8
- Summary: Added `GET /api/availability`, `POST /api/bookings`, `GET /api/queue`, `POST /api/bookings/:id/queue-jump` and `GET /api/schedule`, with shared Zod schemas. A slot lists free machines of every type the service needs and free operators, with travel time. A booking with a slot saves the booking, every machine block and the operator block in one transaction, or nothing at all. The queue jump writes the reason and staff id to the booking and to `audit_log` in one transaction.
- Decisions:
  - The database stays the judge. The availability list is a convenience; the exclusion constraints and the service-hours trigger refuse any double booking, and the error handler turns that into a 409 with a sentence. The race test sends two bookings for the last tractor at once: one gets 201, the other 409, and the loser leaves nothing behind.
  - Travel time is the straight-line distance between villages at 30 km/h, rounded up to 5 minutes, from the village of the machine's previous job on the same day. No depot is modelled, so the first job of a day has no travel. These are assumptions (`travel.ts`) until the owner gives real road times; the block carries the travel in `travel_minutes` so the data stays right when the numbers improve.
  - A machine is listed only if it has enough engine hours left for the job (from the `machine_service_budget` view), so staff do not pick a machine that the database would then refuse.
  - The operator block starts when the earliest machine block starts (including travel), so the operator rides with the machine.
  - The group's own rate wins over the standard rate; no rate or no season for the date is a clear 400.
  - Services use `sql` queries because the generated `DB` type is not on `develop` yet (PR #33). Swap `Database` for `DB` after it merges.
  - Only owner and staff use these routes. Operators see their jobs through the job-card module, and partners are read-only elsewhere.
- Database and migrations: None.
- Checks and results: 70 shared and 42 API tests pass in CI mode. The booking integration suite (14 tests, skipped unless `API_TEST_DATABASE_URL` points to a database whose name contains "test") passes against a real PostgreSQL 15 database: availability, a scheduled booking with a tractor, rotavator and operator at the rate-card price, a second booking taking different machines, 409 "No free tractor at that time" with a full rollback, the race for the last tractor, travel of about 2 hours from Mhow to Bagli, queue order by time asked, a jump refused without a reason and for an operator, the audit row, and the day's schedule.
- Follow-ups: Issue #10 (reschedule, cancel, leave, breakdown reassignment) builds on these services. The booking board screen (issue #9) reads `GET /api/schedule`. Add the integration suite to CI when the quality job gets a database. Rework the travel numbers when real road times exist. The fair-queue rule that decides which queued booking gets the next free slot automatically is not built: staff pick the slot, and the queue shows who is next.

## Update: review by Jayasoorya (PR #38)

- **Base:** retargeted to `develop` (#37 is merged) and merged `origin/develop`. `db` is now optional in `AppDeps` (like `toolCheckouts`), so the other modules' test builders do not need it.
- **Field village:** travel is now measured to the village of the booked **field**, not the farmer's home village, in the booking, the previous-job lookup and the day schedule. `createBooking` checks that the field belongs to the farmer and uses its village. A test books a Mhow farmer's Bagli field and expects the Bagli travel and the Bagli village on the board.
- **Operator window:** availability checks operators from the earliest machine departure, the same window the booking uses, so the board can no longer show an operator as free and then refuse. A test asks for a far village and then books it.
- **Queue paging:** `GET /api/queue` takes `page`, `pageSize` and `q` and returns `{ items, total, page, pageSize, pages }` using `listQuerySchema`.
- **Operator load (non-blocking point taken):** operators are picked by the fewest booked job hours in the week of the slot, then by id, for both the list and the booking. A test shows four jobs on one day use more than one operator.
- **Left for later:** typed queries in `bookings.queries.ts` once the generated types are on `develop` (PR #33); recomputing the travel of a later job when a slot is booked before it; splitting the module's PR size (this work is now three stacked PRs).
