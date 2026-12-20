# J-070: Inspect a tool both ways and settle its ₹1000 deposit

- Date: 20 December 2026
- Contributor/agent: Manoj PN with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/tool-inspection` / issue #89
- Summary: Lending a tool now shows a quotation (the hire for the agreed days, billed on return, and the ₹1000 deposit to take now). Staff go through a five-item checklist and record how the deposit was paid. On return they check the same items beside what was seen at check-out. Late days and damage come out of the deposit, the rest is handed back with its method recorded, and anything above the deposit still reaches the khata. The slip shows the checklist both ways and the refund handover.
- Decisions:
  - The checklist is a fixed enum (`tool_check_item`), so the desk, the slip and reports name items the same way; one row per item per stage, with the primary key refusing a repeat.
  - The database says exactly when a method must exist: a deposit method when there is a deposit, a refund method when the refund is above ₹0, and a reference for UPI.
  - The refund itself is still the settlement view's sum. The API sends the method; SQL keeps it only when money is handed back.
  - Completeness of the checklist is checked by the shared schema, not a trigger. A deferred trigger would have to run after a seed statement that has no checklist yet.
  - The quote is a new `GET /tools/:id/quote` that reuses the checkout's checks and rate, so the quote and the bill cannot disagree.
  - The lend and return now write `audit_log`.
  - Yadhu wrote the tools desk (#86). He was tagged on issue #89 before work began; he has no open tools PR.
- Database and migrations: `0014_tool_inspection.sql` adds two enums, four `tool_checkout` columns with four checks, and `tool_inspection`. The seed records cash deposits and refunds and both checklists, marking the item that a worn, damaged or lost tool failed. `check_constraints.sql` has 103 cases, all passing. The data model, data dictionary and `db-types.ts` are updated.
- Checks and results:
  - `npm run check` passes (API 474, shared 217, web build).
  - The tools tests against PostgreSQL pass on a scratch test database.
  - Against the demo database: quote ₹600 hire + ₹1000 deposit; lend refused without the checklist or the UPI reference; lend by UPI; return with a cracked tank and ₹300 charge refunds ₹700 in cash, adds ₹0 to the khata, and writes both audit rows; a second return is refused.
- Follow-ups: Check the lend and return drawers at 375 px and 1280 px in a browser.
