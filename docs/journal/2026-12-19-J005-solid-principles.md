# J-005: SOLID principles in the engineering standards

- Date: 19 December 2026
- Contributor/agent: Jayasurya, with Claude (AI-assisted)
- Branch / issue / PR: `docs/solid-principles` → `develop`; PR pending
- Summary: Added a SOLID section to `docs/engineering-standards.md` §4 and one line to the §16 definition of done. A table gives each principle, what it means in this project and the question a reviewer asks. Raised the document version to 1.1.
- Decisions: The standards already applied the ideas without naming them (one job per function and file, generic shared components, services as the only entry to a module). The section names them and links to the rule that applies each one, so no rule is new. It sits in §4 and not in a new numbered section, so no existing `§` link changes. It states that SOLID does not mean extra layers, which keeps §15 (no overkill) in force.
- Database and migrations: No schema change.
- Checks and results: Every `§` link and anchor added in the section resolves to an existing heading. No code changed, and the workspace has no `npm run check` script on `develop` yet.
- Follow-ups: Jasil owns this document and reviews the wording. Add a SOLID box to the pull request template if the team wants it checked on every pull request.
