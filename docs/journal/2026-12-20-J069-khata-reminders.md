# J-069: Khata screens and reminders

- Date: 20 December 2026
- Contributor/agent: Yadhu Krishna with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/khata-desk` / #83 / PR to `develop`
- Summary: The office could bill and take a payment only from a finished job, and nothing ever sent the dues or late tool messages. There is now a khata list with search and filters, and a page for each farmer with their bills, payments and the printable bill. Staff can remind a farmer about dues, and the holder of a late tool from the tools desk.
- Decisions:
  - **Once a day is a database rule.** The outbox key holds the farmer or checkout and the day in India, so a second press, or two people at once, cannot leave two messages. The screen says the farmer was already reminded.
  - **Staff press the button.** There is no nightly job. The office knows who has already promised to pay, and messages are passed on by hand anyway.
  - **A module of its own.** Reminders read dues and checkouts and use the outbox service, so khata, tools and outbox do not depend on each other.
  - **One payment form.** The form from the finished job moved to the billing feature, and the khata uses the same one.
  - **Two review notes from #86 are done here**, because this touches the tools desk: its routes send `Cache-Control: no-store`, and the slip of an old return without a bill says it is not in the khata.
- Database and migrations: None. Both message templates were already seeded.
- Checks and results: `npm run check` passes. The new reminder and khata tests also pass on PostgreSQL, including two people reminding the same farmer at once. In the browser on the demo data: search, village and dues filters, a payment, both reminders pressed twice (one message each), the payment form of a finished job, and the screens in Hindi at 375 px.
- Follow-ups: None.
