# J-031: Keep the database tooling tests green after migration 0004 and the demo seed

- Date: 19 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/db-tooling-2` / issue #2 / PR #35
- Summary: Merged `develop` again, now with migration `0004` (#36) and the demo seed (#44). Regenerated the shared Kysely types, which lacked `job_card.counted_engine_hours` from `0004`; that was the failing CI check after J029's merge. Two tests expected no users after seeding; the demo seed adds 15, so they now check that the constraint checks leave the user count as the seed left it.
- Decisions: The assertion's purpose was that `check_constraints.sql` rolls back its test users; comparing the count before and after the checks keeps that guarantee and holds for any seed.
- Database and migrations: No schema change. `packages/db-types/src/database-types.ts` regenerated from migrations 0001-0004.
- Checks and results: `npm run test:db` 13/13 against PostgreSQL 15 in Docker; `npm run check` passes.
- Follow-ups: When #46 (migration 0005) merges, regenerate the types again.
