# J-019: Sign-in, login limits and the live event stream

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `feat/api-login-events` → `develop`; finishes issue #7 (the skeleton shipped in #31)
- Summary: Added `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` and the `GET /api/events` Server-Sent Events stream fed by PostgreSQL `LISTEN/NOTIFY`. Added the shared `loginSchema`, a failed-sign-in limiter and `publish()` for services to announce changes.
- Decisions: Staff and operators use one route, phone plus secret, because the user table has one hash column (a PIN is simply a short secret). A wrong secret, an unknown phone and an inactive user give the same message and take the same time (a dummy hash is compared for an unknown phone). Tries are limited to five per phone and address, and twenty per phone from any address, in 15 minutes, in memory, since one process serves the business. The cookie holds only the user id (`SameSite=Lax`, `Secure` in production). The event listener uses its own connection and reconnects after two seconds if it drops. Payloads carry ids only (a notification is limited to 8000 bytes). `requireAuth` from the skeleton protects the stream, so a deactivated user loses it on the next connection.
- Database and migrations: None. `bcryptjs` (pure JavaScript, no build step) is the only new dependency.
- Checks and results: 35 API tests and 65 shared tests pass. Against a real PostgreSQL 15 database: wrong PIN gave 401, right PIN gave the user and a cookie, `/auth/me` returned the id and role, `/events` without a cookie gave 401, and a `pg_notify` from another session reached an open stream as `event: schedule.changed`.
- Follow-ups: There is no route to create users or reset a PIN yet, so seed users carry the hashes (issue #3). Rate limiting is per process. Mounting `publish()` in each module is part of that module's PR.

## Update: security review of the limiter

- **Race:** the first version checked the limit, awaited the password hash, then counted a failure, so a burst of requests sent together all passed the check. A try is now counted in the same step as the check, before any slow work, and a correct sign-in gives its try back. A test sends 20 wrong tries at once and exactly 5 reach the password check.
- **Many addresses:** keying only on phone and address let one phone be guessed from many addresses. A second limiter keyed on the phone alone, with a higher cap of 20, stops that. The cost is that someone who knows a phone number can lock that account for up to 15 minutes by failing 20 times; for a four-person-run business with a handful of operators that is accepted, and the owner can wait it out or restart the process.
- `X-Forwarded-For` is trusted only from the loopback address (`trust proxy`), so a client cannot choose its own address key. Behind a reverse proxy on another host, set this to that proxy.
