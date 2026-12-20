# J-046: Fix the minimum-charge line text on the bill

- Date: 19 December 2026
- Contributor/agent: Jayasurya with Claude Code (AI-assisted), on Manoj PN's PR #46
- Branch / issue / PR: `feat/edge-case-schema` / issue #4 / PR #46
- Summary: The invoice line that tops a small job up to its minimum charge had its Hindi label saved with the wrong text encoding, so the bill would have shown garbled characters. It now reads "न्यूनतम शुल्क समायोजन" (minimum charge adjustment). The seed `0005_minimum_charge.sql` now says it needs migration `0006`, its number after the renumbering.
- Decisions: Only the label and a comment change; the amounts still come from `job_card_billable` in SQL.
- Database and migrations: None. Comment change in `db/seeds/0005_minimum_charge.sql` only.
- Checks and results: Merged with current develop on PostgreSQL 16: migrations `0001` to `0006` and all seeds load, and `check_constraints.sql` reports no FAIL rows (66 PASS). The journal, migration and file scripts pass.
- Follow-ups: `packages/shared/src/db-types.ts` is generated through `0005` and does not list the `0006` columns yet; regenerate it with `npm run db:types`. The API does not depend on it today (`Database` is `any` in `apps/api/src/lib/db.ts`).
