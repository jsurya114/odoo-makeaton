# J-012: API skeleton

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/api-skeleton` → `develop`; refs #7 (partly done)
- Summary: Added the `apps/api` workspace: Express 5 app and start-up split, config check, structured logger, `HttpError`, database pool with `withTransaction`, the single error handler with a constraint-name message table, a `validate` helper, JWT cookie `requireAuth` and `requireRole`, and `GET /api/health`. 13 tests cover the error mapping and the role guard.
- Decisions: The error table already includes the 0002 rules. A service-hours clash returns 409 with the database's own sentence because it names the machine and the hours. The roles in the guard are `owner`, `office`, `operator` as in the current schema; issue #25 renames them, and that is one type to change. `db.ts` uses a loose `Database` type until issue #2 generates the real one.
- Database and migrations: None.
- Checks and results: `npm run check` passes (13 API tests, 62 shared tests). Started the server and confirmed `/api/health` returns ok and an unknown path returns the standard 404.
- Follow-ups: Login route and `/api/events` (SSE) are the rest of issue #7. Mount feature modules in `app.ts`. Replace the loose `Database` type after #2.
