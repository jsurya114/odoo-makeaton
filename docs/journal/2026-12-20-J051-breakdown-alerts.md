# J-051: Alert the owner and staff when a machine breaks down

- Date: 20 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/breakdown-alerts` / issue #5
- Summary: The follow-up promised on PR #50. #47's `POST /machines/:id/breakdown` moved or queued the jobs and texted the moved farmers, but told no one in the office. It now queues the `breakdown_alert` text for every active owner and staff member, in English, with the machine, the village of its last job that day (or "the yard"), what broke and the engine hours. The answer gains `alerted`, and the route sends `outbox.changed`.
- Decisions: The alerts are written in the breakdown's own transaction, so a failed report leaves no alert and a refused one sends none; the dedupe key `breakdown:<event>:alert:<phone>` sends each person one alert. No mechanic contact: mechanics have no login, and the breakdown body has no mechanic field. Farmers put back in the queue stay listed in `backInQueue` for staff to call, as #47 decided.
- Database and migrations: None. Uses the existing `breakdown_alert` template from the reference seed.
- Checks and results: `bookings.integration.test.ts` on a fresh PostgreSQL 15 test database (migrations and reference seeds): 28 of 28 pass; the breakdown test now checks one English alert per owner or staff member, naming the machine and the fault. `npm run check` passes.
- Follow-ups: The integration test's cleanup cannot delete the demo data (`spare_part_movement` rows point at `maintenance_event`), so it needs a database without `0004_demo_data.sql`.
