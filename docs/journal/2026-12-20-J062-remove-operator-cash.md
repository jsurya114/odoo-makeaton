# J-062: Remove "Cash from the farmer" from the operator's job screen

- Date: 20 December 2026
- Contributor/agent: Jayasurya with Claude Code (AI-assisted)
- Branch / issue / PR: `feat/remove-operator-cash` / no issue (requested: the operator does not hand over cash) / PR to `develop`
- Summary: The operator's job screen no longer has the "Cash from the farmer" form. The owner pays from the office side, so the operator has nothing to record or hand over.
- Decisions: Web only. The form, its hook and its English and Hindi texts are removed. The `/field-cash` routes, the `field_cash` table and the office screens are left as they are, so cash already recorded can still be handed over and nothing in the database or API changes.
- Database and migrations: None.
- Checks and results: `npm run check` passes. Not clicked through in a browser.
