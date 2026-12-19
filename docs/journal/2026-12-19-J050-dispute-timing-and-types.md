# J-050: Explain early disputes and regenerate the database types

- Date: 19 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/edge-case-schema` / issue #4 / PR #46
- Summary: Points 2 to 4 of Jayasurya's review. A dispute on a job that is still running now gets `409 JOB_NOT_FINISHED` ("Finish the job before the farmer disputes it") instead of the generic `CHECK_FAILED` from the `dispute_after_job_finished` rule. `disputeCard` sets `farmer_disputed_at` to `greatest(now(), ended_at)`, so a job finished with a phone clock a few minutes fast can be disputed straight away. `packages/shared/src/db-types.ts` is regenerated for migration `0006`.
- Decisions: The rule stays in the database; the service only checks first so the farmer gets a clear reason. The time is taken in SQL, next to the `ended_at` it is compared with.
- Database and migrations: None. Types regenerated from a fresh database with `npm run db:reset` and `npm run db:types`.
- Checks and results: Fresh PostgreSQL 15: `db:reset` loads migrations `0001` to `0006` and all seeds, and `db:check` gives 66 PASS, 0 FAIL. `npm run check` passes, with a new service test for the early dispute.
- Follow-ups: `minimum_charge_adjustment` still has no description in `docs/data-dictionary.md`, and `scripts/gen-data-dictionary.mjs` stops on `schema_migration`, which has no comment (from #33).
