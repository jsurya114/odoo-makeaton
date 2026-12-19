# J-019: Sign-in, login limits and the live event stream

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/api-login-events` → `develop`; finishes issue #7 (the skeleton shipped in #31)
- Summary: Added `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` and the `GET /api/events` Server-Sent Events stream fed by PostgreSQL `LISTEN/NOTIFY`. Added the shared `loginSchema`, a failed-sign-in limiter and `publish()` for services to announce changes.
- Decisions: Staff and operators use one route, phone plus secret, because the user table has one hash column (a PIN is simply a short secret). A wrong secret, an unknown phone and an inactive user give the same message and take the same time (a dummy hash is compared for an unknown phone). Failures are limited to five per phone and address in 15 minutes, in memory, since one process serves the business; a correct sign-in clears the count. The cookie holds only the user id (`SameSite=Lax`, `Secure` in production). The event listener uses its own connection and reconnects after two seconds if it drops. Payloads carry ids only (a notification is limited to 8000 bytes). `requireAuth` from the skeleton protects the stream, so a deactivated user loses it on the next connection.
- Database and migrations: None. `bcryptjs` (pure JavaScript, no build step) is the only new dependency.
- Checks and results: 35 API tests and 65 shared tests pass. Against a real PostgreSQL 15 database: wrong PIN gave 401, right PIN gave the user and a cookie, `/auth/me` returned the id and role, `/events` without a cookie gave 401, and a `pg_notify` from another session reached an open stream as `event: schedule.changed`.
- Follow-ups: There is no route to create users or reset a PIN yet, so seed users carry the hashes (issue #3). Rate limiting is per process. Mounting `publish()` in each module is part of that module's PR.
