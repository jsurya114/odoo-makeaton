# J-028: Billing, payments and khata API

- Date: 19 December 2026
- Contributor/agent: Yadhu Krishna, with Codex and Claude Code (AI-assisted)
- Branch / issue / PR: `feat/billing-payments-khata` / issue #17 / PR into `develop`
- Summary: Added APIs to bill confirmed job cards, print the bill in Hindi or English, record cash, UPI and bank receipts, and read paginated khata balances.
- Decisions: Line amounts come from `job_card_billable` and the rate saved on the booking. Locking the job cards stops two bills from charging the same work. Payments reduce the farmer's balance, not one bill, and `farmer_balance` stays the only source of balances. Calendar dates are read as text, because a JavaScript Date can move to another day. The payment cursor keeps the database's microseconds, so no receipt is skipped between pages. At the contributor's request, Inversify wires these three services in `container.ts` only. Engineering standards section 4 says no dependency-injection container, so the lead decides in the pull request whether to accept this exception. Services and queries stay plain functions with parameters, so removing it changes one file.
- Database and migrations: No schema change. Uses the existing invoice and payment tables and the `job_card_billable` and `farmer_balance` views.
- Checks and results: `npm run check` passes with 121 tests (53 API, 68 shared). A separate end-to-end run of the API against a throwaway PostgreSQL 17 database passed 20 of 20 checks, including three bills sent at once for one job card and seven receipts within one millisecond. That script is not committed.
- Follow-ups: Send dues reminders through the outbox once its module merges, and build the billing and khata screens. Add an index on `payment (received_at, id)` when the open migration pull requests have merged. Move the payment cursor to the shared `lib/cursor.ts` when the outbox pull request merges. Group-first rate lookup is in pull request #43.
