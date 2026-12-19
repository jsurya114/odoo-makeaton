# J-057: Refuse a straw reaper offer clearly when the service is missing

- Date: 20 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `fix/straw-reaper-service-check` / issue #5 / follow-up to PR #50
- Summary: Jasil's two non-blocking notes on #50. `findHarvestBooking` turned a missing `straw_reaper` service into `Number(null) = 0`, so the offer would fail on the foreign key. It now returns `null`, and `offerStrawReaper` answers `409 NO_STRAW_REAPER` ("No straw reaper service is set up") before writing anything. In `schemas/requests.ts` the `LoggedRequest` comment is back above `LoggedRequest`.
- Decisions: A 409, like the other reasons the offer is refused, because the request is valid but the business data does not allow it.
- Database and migrations: None.
- Checks and results: `npm run check` passes, with a new service test that no follow-up is logged.
- Follow-ups: None.
