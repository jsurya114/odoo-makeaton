# J-012: API skeleton

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/api-skeleton` → `develop`; refs #7 (partly done)
- Summary: Added the `apps/api` workspace: Express 5 app and start-up split, config check, structured logger, `HttpError`, database pool with `withTransaction`, the single error handler with a constraint-name message table, a `validate` helper, JWT cookie `requireAuth` and `requireRole`, and `GET /api/health`. 13 tests cover the error mapping and the role guard.
- Decisions: The error table already includes the 0002 rules. A service-hours clash returns 409 with the database's own sentence because it names the machine and the hours. The roles in the guard are `owner`, `office`, `operator` as in the current schema; issue #25 renames them, and that is one type to change. `db.ts` uses a loose `Database` type until issue #2 generates the real one.
- Database and migrations: None.
- Checks and results: `npm run check` passes (13 API tests, 62 shared tests). Started the server and confirmed `/api/health` returns ok and an unknown path returns the standard 404.
- Follow-ups: Login route and `/api/events` (SSE) are the rest of issue #7. Mount feature modules in `app.ts`. Replace the loose `Database` type after #2.

## Update: review of PR #31

- `requireAuth` now takes a user loader (`createUserLoader(db)` in production, a fake in tests), reads `id`, `role` and `is_active` from `app_user` on every request and answers 401 for a missing, inactive or unknown-role user. The token carries only the user id (`signSession(userId)`), so a role change or deactivation applies at once. `jwt.verify` is pinned to HS256.
- `loadConfig` needs a `JWT_SECRET` of at least 32 characters and refuses any value starting `change-me`; `.env.example` leaves it empty with the `openssl rand -hex 32` command.
- Roles come from `@dharti/shared` (`UserRole`, `USER_ROLES`), not a hand copy.
- Malformed JSON returns 400 `BAD_JSON`, an oversized body 413 `TOO_LARGE`; the body limit is 100 KB as in standards section 12.
- `validate` stores parsed values on `req.validated`, declared with `user`; no casts.
- Added the two meter checks from PR #28 to the error table.
- Checks: 24 API tests pass (forged owner token, missing user, inactive user, removed role, changed role, alg=none, example secret, bad JSON, oversized body); typecheck passes.
- Limitations, not in this PR: login rate limiting and CORS to the web origin come with the login route; the loose `Database` type stays until #33 merges.
