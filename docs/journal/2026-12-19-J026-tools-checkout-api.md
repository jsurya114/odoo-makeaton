# J-026: Tool checkout and settlement API

- Date: 19 December 2026
- Contributor/agent: Yadhu Krishna, with Codex and Claude Code (AI-assisted)
- Branch / issue / PR: `feat/tool-checkouts-api` / issue #16 / PR #43
- Summary: Added owner/staff API routes for tool checkout, return, settlement detail, and paginated current/overdue/returned lists.
- Decisions: Rate lookup prefers the farmer group's current rate and falls back to the standard rate. The configured rental service deposit and rate are snapshotted when a tool leaves. The existing partial unique index protects concurrent checkouts, and the database settlement view remains authoritative for fees, refunds and shortfalls. The tools service does not write to outbox or billing tables; reminders and posting a shortfall to khata remain with those dependent modules. After review, a damaged or lost tool is refused with `409 TOOL_UNAVAILABLE`, even when its return is saved at the same moment, ids are sent as numbers, and the role guard covers only `/tool-checkouts`.
- Database and migrations: No schema change; uses `tool_checkout_settlement`, existing checkout constraints and indexes.
- Checks and results: `npm run check` passes. A separate run of the API against a throwaway PostgreSQL 17 database passed, covering the damaged and lost refusals and the 3 days late, cracked tank settlement. That script is not committed.
- Follow-ups: Add a way to mark a repaired tool as good again. Connect overdue reminders through the outbox service and post any shortfall through billing/payments. Add the tools desk screens in the web application.
