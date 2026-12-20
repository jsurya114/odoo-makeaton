# J-071: Integrate tool inspection with the khata desk

- Date: 20 December 2026
- Contributor/agent: Jasil M with Codex (AI-assisted)
- Branch / issue / PR: `feat/tool-inspection` / #89 / #91
- Summary: Resolve the integration blockers introduced by merging the khata desk (#90) before tool inspection (#91).
- Decisions:
  - Keep both the inspection and reminder translations in English and Hindi, including the unbilled-return label.
  - Preserve the tools routes' no-store middleware and unbilled-return handling.
  - Record a cash deposit method in the reminder integration test fixture to satisfy migration 0014.
- Database and migrations: No new schema change; migration 0014 and its checks are unchanged.
- Checks and results: Reset a dedicated local PostgreSQL test database, pass all 103 constraint checks, and pass all eight real PostgreSQL tests in the tools and reminders integration suites.
- Follow-ups: Browser verification of the drawers at mobile and desktop widths, as noted in J-070.
