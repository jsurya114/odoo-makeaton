# J-078: Offer freed slots to the next waiting farmers

- Date: 2026-12-20
- Contributor/agent: Jasil M with Claude Code
- Branch / issue / PR: `feat/offer-freed-slots` / PS-8 waiting list / PR to follow
- Summary: When a booking is cancelled, the booking board now shows the freed slot with up to three suggested farmers from the waiting list, in queue order, each with a "Give this slot" button. Before this, the office had to notice the gap and search the list by hand.
- Decisions: Suggestions only. The office still decides, and giving the slot is the existing reschedule, so the audit log and rules stay as they were. Freed slots are read from cancelled job blocks, which the schedule already keeps as history. Each candidate is checked with the normal availability search, so the suggestion cannot name a farmer the engine would refuse. The offered slot is a machine of that type at that time; the machine is chosen on booking and may differ.
- Database and migrations: No database change. New read-only route `GET /queue/offers` (office only) in `docs/api.md`.
- Checks and results: Typecheck for shared, api and web. Booking integration suite against a PostgreSQL database holding the reference seeds: 33 of 33 passed, including two new tests (queue order and jump, farmer leaves the offer once booked, past slots not offered, office-only access). Checked in the browser.
- Follow-ups: The integration suite fails on a database that also holds the demo seed, because its cleanup is blocked by job cards with engine hours and spare part movements. Run it on a database with the reference seeds only until the cleanup is fixed.
