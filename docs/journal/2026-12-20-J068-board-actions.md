# J-068: Actions on the booking board

- Date: 20 December 2026
- Contributor/agent: Yadhu Krishna with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/board-actions` / #82 / PR to `develop`
- Summary: The routes to place, move and cancel a booking, jump the queue, record leave and report a breakdown had no screen, so a farmer on the waiting list got stuck. The board now does all of them. A row of the waiting list and a job on the grid open the same side panel; leave and breakdown have their own buttons.
- Decisions:
  - **One panel for a booking.** Giving a first slot and moving a job use the same route, so they share one form. A waiting booking can also move up the list.
  - **The server decides.** The screen does not guess what is free. A refusal (no machine left, a started job, an operator with jobs) shows the server's sentence inside the form, and what was typed stays.
  - **Leave over booked jobs is refused first.** The answer names the jobs, and the office ticks a box to hand them to other operators.
  - **A breakdown ends with a list, not a toast.** It shows who was moved, and who is back on the waiting list and must be called, with a call button.
  - The shared schemas check each form through a new `checkInput` helper, because what is typed (India time) differs from what is sent.
- Database and migrations: None. `GET /operators` is new, for the leave form. The breakdown answer now names the moved farmers too, and its type moved to the shared package.
- Checks and results: `npm run check` passes (API 424 passed, shared 210). The booking suite passes on PostgreSQL (31). Each action was tried in the browser on the demo data, including a started job, a full slot, a short reason and leave over a booked job, and the panel was checked in Hindi at 375 px.
- Follow-ups: Leave and breakdown blocks cannot be removed from the board yet. The grid shows 6 am to 8 pm only.
