# J-017: React shell review fixes

- Date: 19 December 2026
- Contributor/agent: Yadhu Krishna, with Codex (AI-assisted)
- Branch / issue / PR: `feat/react-shell` / issue #15 / PR #27
- Summary: Addressed reviewer feedback for the React shell, API integration, localized login, shared validation errors, and current workspace checks.
- Decisions: The shell links only to implemented routes. Login uses the shared API contract and configured Vite `/api` proxy, displays API field and form errors, and persists the selected language. Sign-out calls the API logout endpoint and clears the cached user after success. The lockfile includes platform-specific native optional packages for clean installs on developer machines and CI.
- Database and migrations: No schema change.
- Checks and results: `npm ci` passes with zero reported vulnerabilities. `npm run check` passes formatting, lint, API/web/shared typechecks, API and shared tests, and the production web build. `GET http://localhost:5173/api/health` returns the API health JSON through the Vite proxy.
- Follow-ups: Add shadcn/ui primitives. Feature owners add their menu item alongside each route.
