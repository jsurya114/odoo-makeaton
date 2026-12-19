# J-001: Repository standards and confirmed stack

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `chore/repo-standards` → `develop`; PR pending
- Summary: Added the contributing guide, git hooks (commit message, no commits on `main` or `develop`, branch names and protected pushes), PR template, commit template, engineering standards, naming conventions, documentation rules, the docs index, stubs for requirements, API and data model, and agent instructions. Moved the schema, seed and checks from `plan/db/` to `db/migrations/`, `db/seeds/` and `db/checks/`, and the plan to `docs/implementation-plan.md`.
- Decisions: The stack is local PostgreSQL 15 at the core, SQL migrations, Kysely, Express 5 with strict TypeScript, shared Zod schemas, pg-boss, NOTIFY to SSE, React 19 with Vite, TanStack Query, Tailwind 4 and shadcn/ui, react-i18next, a PWA, local uploads, HTML print bills, and an outbox instead of third-party messaging or payment APIs. It replaces the Prisma-based plan and the hosted services in the Slack proposal. The standards require reusable shared modules, paginated lists, a defined caching policy and a consistent UI.
- Database and migrations: No schema change. Files moved only; the schema becomes migration `0001_initial_schema.sql`.
- Checks and results: Hook tests recorded in the PR. The schema checks passed 17 of 17 earlier today, before the move.
- Follow-ups: Fill `docs/requirements.md` by H+0:30. Scaffold the npm workspace and add the `check`, `db:migrate`, `db:reset` and `db:types` scripts. The repository owner turns on branch protection for `main` and `develop`.
