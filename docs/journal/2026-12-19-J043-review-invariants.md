# J-043: Close the PR #46 data integrity comments

- Date: 19 December 2026
- Contributor/agent: Manoj PN, with Codex (AI-assisted)
- Branch / issue / PR: `feat/edge-case-schema` / issue #4 / PR #46
- Summary: Preserve the booking minimum-charge snapshot on ordinary updates, select a new snapshot only when its service changes, and require dispute notes and timestamps to remain paired and dated no earlier than job completion. The job-card API now records the dispute timestamp and keeps the note after confirmation. Invoice creation uses the SQL-calculated minimum adjustment.
- Decisions: Backfill legacy dispute timestamps from `ended_at`; fail the migration with a clear error if an old dispute note belongs to an unfinished card. Keep the existing base invoice line and add a separate adjustment line when the SQL view calculates a positive minimum-charge adjustment.
- Database and migrations: Merge `0005_field_jobs.sql` from develop and rename this migration to `0006_booking_edge_cases.sql`.
- Checks and results: `npm run check` passes (268 API tests passed, 25 database-dependent API tests skipped, 172 shared tests, formatting, lint, type checks and web build). The 68 PostgreSQL constraint checks could not be run here because this environment has no `psql` or configured database.
- Follow-ups: Confirm CI and the database checks on GitHub before merging.
