# J-033: Booking board screen

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/booking-board` → `develop`; issue #9
- Summary: Added the Bookings screen to the React shell: the day's machines on a time grid (6am to 8pm, Indian time), a date picker with previous, next and today, and the waiting list as a paged table. The screen is live: it listens to `GET /api/events` and refetches when `schedule.changed` or `queue.changed` arrives, and shows a Live or Not live badge.
- Decisions: Blocks are placed by minutes in Indian Standard Time whatever the viewer's time zone is, so a laptop set to another zone still shows 6am at the left edge. The pure placement code (`blockPosition`, `formatIstTime`, `todayInIst`) lives in `@dharti/shared` with tests, because the web package has no test runner yet and adding one would change the lockfile. A block includes the drive time, so a job starting at 11am in a village two hours away starts its block at 9am; the tooltip and accessible label say `120 min travel`. The board is for owner and staff; operators see only Overview for now. Page, labels and table headings are in English and Hindi. Server events carry ids only, so the screen refetches instead of patching rows.
- Database and migrations: None.
- Checks and results: the shared package has four new tests. In the browser against a real PostgreSQL 15 test database with the booking API from #38 and #47: sign in as staff, open Bookings, pick 6 July 2026 and see the blocks on the right machines with farmer and village; create a booking through the API while the page was open and it appeared without a reload; the waiting list showed the sarpanch-priority farmer with the reason. `npm run check` passes.
- Follow-ups: This screen reads `/schedule` and `/queue`, which arrive with #38 (the page shows an error with a retry button until that is merged). Booking, cancel, reschedule and queue-jump actions on the screen need the forms from the requests screens; operator leave and breakdown buttons come with them. Block colors for service and leave kinds can be added once those appear on the board.

## Update: operators on the grid, booking form and conflict toast (rest of issue #9)

- **Operators by hour:** the grid now has a row for each operator who has a job or leave that day, under the machine rows. Operators with a free day are not listed, so a quiet day is not a wall of empty rows.
- **Booking form:** the New booking button opens a form on the board: find and choose the farmer, then one of their fields, the service, the date, the quantity and, optionally, a start time and hours. With a start time the booking is scheduled at once; without one it joins the waiting list. Validation messages sit under the fields.
- **Conflict toast:** a refused booking shows the server's own sentence in a red toast, for example "No free combine harvester at that time". Success shows a green toast. Toasts close by themselves after 7 seconds, and an error is announced to screen readers.
- **API:** `GET /api/services` (office staff and owner) lists the rental services for the form's choice list; it has a test and an entry in `docs/api.md`. The branch now also contains the booking engine (#38), because the form posts to it, so merge #38 first.
- **Checked in a browser:** an empty form shows the field and service errors; a booking made from the form shows the green toast and appears on the board; a harvester booking with none free shows the red toast with the server's message; an operator row appears on a day with work.

## Update: review by Jayasoorya (PR #49)

- **Blocks from an earlier day:** `/schedule` returns every block that touches the day, and the first version placed a block by its clock time only. A breakdown reported at 6pm yesterday that runs to 10am today was drawn from 6pm to 8pm today. `blockPosition` now takes the selected date and measures from that day's own midnight (India time), clipping to the 6am to 8pm window, so the same block shows 6am to 10am today and 6pm to 8pm yesterday. Tests cover a block that began the day before, one that runs past the end of the day, and one fully outside it.
- **Small points taken:** the hour marks come from translations (`board.hour`, so Hindi reads "6 बजे"), the schedule retry button has `type="button"`, and a line above the waiting list says numbers count within each service, because every service has its own number 1.
