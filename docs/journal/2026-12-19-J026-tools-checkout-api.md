# J-026: Tool checkout and settlement API

- Date: 19 December 2026
- Contributor/agent: Yadhu Krishna, with Codex (AI-assisted)
- Branch / issue / PR: `feat/tool-checkouts-api` / issue #16 / pending
- Summary: Added owner/staff API routes for tool checkout, return, settlement detail, and paginated current/overdue/returned lists.
- Decisions: Rate lookup prefers the farmer group's current rate and falls back to the standard rate. The configured rental service deposit and rate are snapshotted when a tool leaves. The existing partial unique index protects concurrent checkouts, and the database settlement view remains authoritative for fees, refunds and shortfalls. The tools service does not write to outbox or billing tables; reminders and posting a shortfall to khata remain with those dependent modules.
- Database and migrations: No schema change; uses `tool_checkout_settlement`, existing checkout constraints and indexes.
- Checks and results: API/shared typechecks and 115 tests pass when run directly (47 API, 68 shared); `npm run check` could not launch because Node was blocked resolving the user profile path.
- Follow-ups: Connect overdue reminders through the outbox service and post any shortfall through billing/payments. Add the tools desk screens in the web application.
