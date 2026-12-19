# Instructions for coding agents

Before every task, read:

1. [docs/engineering-standards.md](docs/engineering-standards.md): stack, structure, reusable modules, pagination, caching, database, validation, UI and the definition of done
2. [docs/journal/README.md](docs/journal/README.md), the five newest journal entries, and every entry related to the task
3. [CONTRIBUTING.md](CONTRIBUTING.md), [docs/naming-conventions.md](docs/naming-conventions.md) and [docs/documentation-rules.md](docs/documentation-rules.md)
4. The relevant `PS-n` in [docs/requirements.md](docs/requirements.md), the [implementation plan](docs/implementation-plan.md), [docs/api.md](docs/api.md) and [docs/data-model.md](docs/data-model.md)

Rules that agents most often break here:

- **Reuse first.** Search `packages/shared`, `apps/api/src/lib`, `apps/web/src/lib` and `apps/web/src/components/common` before writing a helper, hook or component. Never duplicate one.
- **Paginate every list** with the shared `listQuerySchema` and `paginate()` or `paginateByCursor()`.
- **Cache by the policy** in engineering standards §8: query key factories, targeted invalidation, SSE-driven refresh, and no server caching of money or schedules.
- **Clean UI**: theme tokens, shadcn/ui and the shared components only; loading, error and empty states; all text through `t()`.
- **SQL owns the schema.** Change it only with a new file in `db/migrations/`. Money is calculated in SQL.
- No hosted databases, backend-as-a-service or third-party APIs.

Work on a `<type>/<kebab-case>` branch off `develop`, never on `main` or `develop`. Use a Conventional Commit message for every commit (CONTRIBUTING.md §3) and never bypass the hooks. Record every change in a new journal entry in the same pull request, stating the database impact. Never push without the team member's go-ahead.

`docs/engineering-standards.md` wins when instructions conflict.
