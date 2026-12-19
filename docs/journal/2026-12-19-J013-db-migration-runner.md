# J-013: Migration runner and Kysely types

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/db-migration-runner` → `develop`; closes #2 except the CI hook
- Summary: Added `scripts/db.mjs` and the `db:migrate`, `db:seed`, `db:reset`, `db:check` and `db:types` commands. Migrations and seeds run in filename order through `psql`; applied files are recorded in `schema_migration` and `seed_applied`, so a second run does nothing. `db:types` generates `packages/shared/src/db-types.ts` from the live schema (46 relations).
- Decisions: Used `psql` so the team runs the same SQL the database sees, with no extra migration library. Types are committed so typecheck works without a database. Codegen output is exported as `@dharti/shared/db-types`, not from the main entry, so the web app never bundles Kysely types. `db:check` is not part of `npm run check`: the pre-push hook runs `npm run check`, and requiring a database there would block pushes for anyone without one.
- Database and migrations: No schema change. Two ledger tables are created by the runner.
- Checks and results: On a fresh database, `db:reset` applied 0001 and its seed; `db:migrate` run again reported nothing to apply; `db:check` printed 17 PASS and 0 FAIL; `db:types` generated 611 lines; `npm run check` passes.
- Follow-ups: Regenerate types after migration 0003 (PR #28) and after Manoj's migrations. The API's loose `Database` type in `apps/api/src/lib/db.ts` should import `DB` from `@dharti/shared/db-types` once PR #31 and this PR are both merged.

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
- Regenerated `db-types.ts` from migrations 0001 to 0003. The API's `Database` type is now the generated `DB`, which caught a real error: user ids are bigints in the types, so the user lookup passes the id as a string.
