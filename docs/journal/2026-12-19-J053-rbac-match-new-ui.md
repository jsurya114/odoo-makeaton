# J-053: Match screen access to the API's role rules after the redesign

- Date: 19 December 2026
- Contributor/agent: Jayasurya Suryadas, with Claude (AI-assisted)
- Branch / issue / PR: `fix/rbac-match-new-ui` → `develop`
- Summary: After the redesign in [J-047](2026-12-19-J047-ui-redesign.md) the menu hid screens by role, but the routes did not. An operator who typed `/bookings`, `/farmers`, `/requests` or `/outbox` got a page whose every call the API refused with `403`, and the owner or staff could open `/jobs/:bookingId`, whose start, finish, photo, confirm and cash actions are operator-only. Screen access now lives in one list, `SCREEN_ROLES` in `@dharti/shared`, which mirrors each screen's `requireRole()` guards. The menu and a new `RequireScreen` route guard both read it, and a role on a screen it may not open goes to its own home: the overview for the owner and staff, "My day" for an operator. The owner dashboard from PR #61 opens to the owner only, as `GET /dashboard` allows.
- Decisions: The API stays as it is; no screen needed a role the API refuses, so no access was widened. The operator's menu no longer shows Overview, which only sent them on to "My day". Partners still see the pending-access notice, because migration `0002` gives them no permissions. `GET /jobs` lets the owner and staff see every operator's day, but no office screen uses it yet; that is left for a team decision.
- Database and migrations: No schema or seed change.
- Checks and results: `npm run check` passed (format, lint, typecheck, tests passed, including 5 new screen-access tests, 25 database integration tests skipped, production build).
- Follow-ups: A new screen needs an entry in `SCREEN_ROLES`, `SCREEN_PATHS` and the menu, plus a `RequireScreen` group in `router.tsx`.
