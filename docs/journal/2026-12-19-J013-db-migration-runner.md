# J-013: Migration runner and Kysely types

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/db-migration-runner` → `develop`; closes #2 except the CI hook
- Summary: Added `scripts/db.mjs` and the `db:migrate`, `db:seed`, `db:reset`, `db:check` and `db:types` commands. Migrations and seeds run in filename order through `psql`; applied files are recorded in `schema_migration` and `seed_applied`, so a second run does nothing. `db:types` generates `packages/shared/src/db-types.ts` from the live schema (46 relations).
- Decisions: Used `psql` so the team runs the same SQL the database sees, with no extra migration library. Types are committed so typecheck works without a database. Codegen output is exported as `@dharti/shared/db-types`, not from the main entry, so the web app never bundles Kysely types. `db:check` is not part of `npm run check`: the pre-push hook runs `npm run check`, and requiring a database there would block pushes for anyone without one.
- Database and migrations: No schema change. Two ledger tables are created by the runner.
- Checks and results: On a fresh database, `db:reset` applied 0001 and its seed; `db:migrate` run again reported nothing to apply; `db:check` printed 17 PASS and 0 FAIL; `db:types` generated 611 lines; `npm run check` passes.
- Follow-ups: Each API module moves its queries to the generated `DB` type in its own PR; then `Database` in `apps/api/src/lib/db.ts` becomes `DB`.

## Update: security review fix

- The runner passed `DATABASE_URL` to `psql` as an argument, so a password would appear in the process list and in error messages. It now splits the URL into `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD` in the child's environment and prints only psql's own error text.
- Checked: `db:reset` and `db:check` still work (17 PASS); a failing connection with a password in the URL prints no password.
- Second review finding: splitting `DATABASE_URL` dropped its query parameters, so `?sslmode=require` would have connected without TLS. The runner now maps `sslmode`, `sslrootcert`, `sslcert`, `sslkey`, `channel_binding`, `connect_timeout` and `application_name` to their `PG*` variables and stops on any other parameter. Checked: `sslmode=require` against a server without TLS fails with "SSL was required", and an unknown parameter is refused.

## Update: review of PR #33

- Regenerated `db-types.ts` after merging `develop`: `UserRole` is now `operator | owner | partner | staff` and `maintenance_event.mechanic_contact` replaces `mechanic_id`. PR #28 adds `0003`, so whichever merges second must run `npm run db:reset && npm run db:types` again.
- `db:check` now exits 1 when any row is `FAIL` or no row is `PASS`. Checked by dropping the double-booking constraint: 2 FAIL rows and exit code 1.
- `db:reset` refuses any host other than localhost, 127.0.0.1 or ::1 unless `ALLOW_REMOTE_RESET=1` is set. Checked against a made-up remote host.
- Not done (non-blocking, follow-up): recording an applied file in the same `psql` call as the migration.

## Update: merged with develop

- Merged `develop` (CI, API skeleton, migrations 0002 and 0003, data dictionary). `package.json` conflicted on scripts; kept both the `db:*` and `docs:dictionary` scripts and regenerated the lockfile.
- Regenerated `db-types.ts` from migrations 0001 to 0003. (Later superseded: the API keeps a loose `Database` type, see the last update below.)

## Update: merged with develop (types through migration 0004)

- Regenerated `db-types.ts` from a database migrated by the runner through 0004, so it includes `job_card.counted_engine_hours` and the two ledger tables (46 tables and views in all).
- The API's `Database` type is **back to loose**, as on `develop`. With the generated `DB`, ten queries in the billing and tools modules, written since the first version of this PR, do not type-check (a number passed for a bigint id, a SQL expression for a date). Moving them belongs in those modules' own PRs, so this PR ships the generated types and the `db:types` script and leaves `Database` alone. Each module can adopt `Kysely<DB>` when its queries are fixed; the switch in `db.ts` is one line once all pass.
- Resolved the `package.json` conflict by keeping develop's lint, format and check scripts with this PR's `db:*` scripts and dev dependencies, and rebuilt the lockfile on develop's.

## Update: types through migration 0005

- Merged `develop` again (migration 0005 from #42 added the `field_cash` table and the `operator_job` view) and regenerated `db-types.ts` from a database built by `npm run db:reset`: 49 tables and views, including `FieldCash` and `OperatorJob`. `npm ci` resolves against the lockfile, and `npm run check` passes.
