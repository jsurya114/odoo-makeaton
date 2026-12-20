# J-084: When no machine or operator is free, the booking form offers the waiting list

- Date: 20 December 2026
- Contributor/agent: Jayasurya with Claude Code (AI-assisted)
- Branch / issue / PR: `fix/no-resource-waiting-list`
- Summary:
  - A booking with a start time picks the nearest free machine of each type needed and, for services with an operator, the free operator with the lightest week (ties by id), in one transaction. If no machine or no operator is free, nothing is saved and the API answers `409 SLOT_NOT_FREE` with what is missing.
  - The form used to show that as a short message and leave the office to work out the next step. It now shows what is missing beside the form and offers "Add to the waiting list instead", which saves the same booking without a slot, so the farmer's request is never lost. The existing freed-slot suggestions then offer the farmer a slot when one frees up.
- Decisions: No API change: the waiting list is the same booking without a slot. Choosing another time stays possible, because the form keeps everything typed.
- Database and migrations: None.
- Checks and results: `npm run check` passes (web).
- Follow-ups: Suggest the next free start times for the day beside the message.
