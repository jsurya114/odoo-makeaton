# J-073: Migrate on Windows, and the service due list

- Date: 20 December 2026
- Contributor/agent: Yadhu Krishna with Claude Code (AI-assisted)
- Branch / issue / PR: `fix/migrate-and-service-due` / no issue / PR to `develop`
- Summary: `npm run db:migrate` and the other database commands now work on Windows. `GET /machines/service-due` answers again instead of `400`.
- Decisions:
  - `scripts/db.mjs` finds the repository with `fileURLToPath` and takes file names with `basename`. It also accepts the `\r\n` that psql prints on Windows, without which every migration looked new.
  - psql always reads the SQL files as UTF-8, so Hindi names are stored correctly whatever the system code page is.
  - The maintenance router is mounted before the machines router, because `/machines/:id` read "service-due" as a machine id. The old test mounted the maintenance router alone, so a new test mounts both.
- Database and migrations: No schema change.
- Checks and results: The new route test fails without the fix and passes with it. On Windows, on an empty PostgreSQL 17 database: 14 migrations and 4 seeds applied, a second run applied nothing, and all 103 database checks passed. `npm run check` passes.
- Follow-ups: A database built by hand, without `schema_migration`, needs its existing migrations recorded there before `db:migrate` can continue from the right file.
