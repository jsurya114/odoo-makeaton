# J-042: Close workshop API review comments

- Date: 19 December 2026
- Contributor/agent: Manoj PN with Codex (AI-assisted)
- Branch / issue / PR: `feat/workshop-api` / issue #5 / PR #50
- Summary: Make breakdown alerts transactional with the maintenance update, release only scheduled jobs that have not started, validate purchase quantities strictly, and disable caching on parts responses. Preserve the latest request de-duplication fixes from develop while adding the harvest-to-straw-reaper follow-up request and its outbox offer. Job completion now triggers the offer for finished harvests.
- Decisions: Lock and recheck affected bookings before returning them to the queue; make the status transition conditional so a job that starts concurrently keeps its slot. Use the existing outbox for the breakdown alert inside the maintenance transaction. Keep the harvest follow-up idempotent by parent booking and the offer message idempotent by booking key.
- Database and migrations: No schema change. Adds query use of the existing `booking_request.parent_booking_id` field.
- Checks and results: `npm run check` passes (304 API tests passed, 25 database-dependent API tests skipped, 189 shared tests, formatting, lint, type checks and web build).
- Follow-ups: PR #47 has merged a separate `POST /machines/:id/breakdown` reassignment workflow. This PR keeps the workshop `POST /machines/:id/breakdowns` repair timeline and notification workflow; reviewers should choose one canonical reporting route before combining them.
