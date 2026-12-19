# J-063: Request, booking and job stay in step

- Date: 20 December 2026
- Contributor/agent: Yadhu Krishna with Claude Code (AI-assisted)
- Branch / issue / PR: `fix/booking-flow-links` / #79 / PR to `develop`
- Summary: A booking now becomes `in_progress` when the operator starts and `completed` when they finish. `POST /bookings` takes an optional `requestId`: the booking is linked to the request, and the request becomes `booked`. Booking a slot directly queues the booking-confirmed text, as rescheduling already did. The request inbox has a "Book now" button that opens the booking form with the farmer filled in.
- Decisions: The booking status changes in the same transaction as the job card, so the two can never disagree. The booking is completed when the operator finishes, not when the farmer confirms: the machine is free from then on, and the job card keeps the farmer's answer. A booking made from a request is queued at the time the farmer first asked, so waiting for a call back costs no place. The request row is locked while it is booked, so two staff cannot book it twice. If staff pick another farmer in the form, the request is left open.
- Database and migrations: None. Bookings whose job finished before this change keep their old status; run `npm run db:reset` on a local database to start clean.
- Checks and results: `npm run check` passes. The booking tests against a real PostgreSQL database pass (30, five of them new), twice in a row on the same database: one confirmation per slot, the request link and its time, two staff racing for one request, another farmer's request refused, and the status through start and finish. "Book now" was tried in a browser on a seeded database.
- Follow-ups: Giving a waiting farmer a slot from the screen is #82.
