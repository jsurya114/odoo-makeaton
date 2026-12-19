# J-035: Close the PR #46 data integrity comments

- Date: 19 December 2026
- Contributor/agent: Manoj PN, with Codex (AI-assisted)
- Branch / issue / PR: `feat/edge-case-schema` / issue #4 / PR #46
- Summary: Preserve the booking minimum-charge snapshot on ordinary updates, select a new snapshot only when its service changes, and require dispute notes and timestamps to remain paired and dated no earlier than job completion.
- Decisions: Backfill legacy dispute timestamps from `ended_at`; fail the migration with a clear error if an old dispute note belongs to an unfinished card. Add SQL checks for caller edits, service changes, note-only disputes and disputes dated before completion.
- Database and migrations: No new migration file; update the unmerged schema migration. Migration number coordination with #42 remains pending.
- Checks and results: Pending after merging the latest `develop` branch.
- Follow-ups: Coordinate #42's dispute writes and the billing API's use of `job_card_billable` before merge.
