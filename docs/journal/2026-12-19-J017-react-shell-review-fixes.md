# J-017: React shell review fixes

- Date: 19 December 2026
- Contributor/agent: Yadhu Krishna, with Codex (AI-assisted)
- Branch / issue / PR: `feat/react-shell` / issue #15 / PR #27
- Summary: Addressed reviewer feedback for the React shell, API integration, localized login, shared validation errors, and current workspace checks.
- Decisions: The shell links only to implemented routes. Login uses the configured Vite `/api` proxy, displays API field and form errors, and persists the selected language. The lockfile includes both Windows and Linux native optional packages so clean installs work on developer machines and CI. The API must provide a logout contract before sign-out can be added.
- Database and migrations: No schema change.
- Checks and results: `npm ci` passes with zero reported vulnerabilities. `npm run check` passes formatting, lint, API/web/shared typechecks, 24 API tests, 65 shared tests, and the production web build. `GET http://localhost:5173/api/health` returns the API health JSON through the Vite proxy.
- Follow-ups: Add shadcn/ui primitives and sign-out after the team agrees the logout API contract. Feature owners add their menu item alongside each route.
