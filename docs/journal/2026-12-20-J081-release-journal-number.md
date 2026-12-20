# J-081: Repair the release journal numbering

- Date: 20 December 2026
- Contributor/agent: Jasil M with Codex (AI-assisted)
- Branch / issue / PR: `fix/release-journal-number` / release PR #96
- Summary: Restore the repository-rule check by resolving the duplicate J074 entries from PRs #93 and #94.
- Decisions: Keep the real farm photos entry at J074 and renumber the staff/operator sign-up entry to J075, matching the renumber proposed in #98 without including its authentication changes. Keep all other text intact. Reserve J077 for this repair because J076 is in use on open branches.
- Database and migrations: None.
- Checks and results: The journal and title checks pass locally, and the full `npm run check` passes (format, lint, types, tests and build). No application code changed.
- Follow-ups: After review and merge into develop, wait for release PR #96 to pass CI. Coordinate J076 numbering before merging #97 and #98.
