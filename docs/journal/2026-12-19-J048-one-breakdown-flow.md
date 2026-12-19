# J-048: Keep one breakdown flow

- Date: 19 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/workshop-api` / issue #5 / PR #50
- Summary: Jayasurya's review (option 1). `POST /machines/:id/breakdowns` is removed, with its service, queries, shared schema, tests, the `breakdown_wait` template and its doc section. #47's `POST /machines/:id/breakdown` is now the only breakdown flow: it moves jobs to a free machine of the same type and queues the rest. This PR keeps the service due list, spare parts and the straw reaper offer. `develop` is merged in, and `docs/api.md` and `docs/requirements.md` are rebuilt from `develop`, because an earlier conflict resolution had dropped other people's text and statuses.
- Decisions: The mechanic contact and the alerts to the owner, staff, mechanic and waiting farmers belong on top of #47's endpoint, in one transaction with it, so they come in a follow-up. PS-21 stays `todo` until then. The service due route now sets `no-store` on itself only, not on every `/machines` path.
- Database and migrations: None. The reference seed is back to `develop`'s templates.
- Checks and results: `npm run check` passes.
- Follow-ups: Breakdown alerts on top of #47 (`breakdown_alert` to the owner, staff and mechanic; a delay message to waiting farmers), then mark PS-21 and issue #5 done.
