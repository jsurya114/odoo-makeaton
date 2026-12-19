# J-054: Merge develop into the workshop API and reuse the shared helpers

- Date: 20 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/workshop-api` / issue #5 / PR #50
- Summary: Jayasurya's review. `develop` (with #61 and #63) is merged in: `app.ts` mounts the dashboard, maintenance and parts routers side by side, `docs/api.md` keeps both the dashboard and the workshop sections, and `docs/requirements.md` keeps PS-21 `doing` from #63 with PS-19, PS-20 and PS-22 `doing` here. `requests.service.ts` is back on `resolveMoment` from `lib/moment.ts` with the limits from `@dharti/shared`; the local `checkCallTime`, `MAX_FUTURE_MINUTES` and `MAX_AGE_DAYS` from an older conflict resolution are removed. `parts.service.ts` uses `announce` from `lib/announce.ts` instead of its own copy.
- Decisions: Four `doing` cells had an extra space (PS-21 among them, from #63); all now match the table.
- Database and migrations: None.
- Checks and results: `npm run check` passes.
- Follow-ups: None for this PR; issue #5 is complete once it merges (alerts merged in #63).
