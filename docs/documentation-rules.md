# Documentation rules

| Field             | Value                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------- |
| Version           | 1.0                                                                                       |
| Owner             | Team lead (Jasil M)                                                                       |
| Last updated      | 19 December 2026                                                                          |
| Related documents | [Engineering standards](engineering-standards.md) · [CONTRIBUTING.md](../CONTRIBUTING.md) |

The evaluator opens the repository before running the app. Documentation is how they find out, in two minutes, what we built, how to run it and who did what. These rules keep it accurate without slowing us down.

---

## 1. What documents exist

| Document                                                    | Purpose                                                                                    | Owner                     | Must be complete by                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------- | ---------------------------------------------------------------------- |
| [`README.md`](../README.md)                                 | The front page: problem, features, stack, setup, demo logins, screenshots, team            | Lead                      | Setup section by checkpoint 1; complete before the feature freeze ends |
| [`docs/requirements.md`](requirements.md)                   | The brief split into numbered requirements (`PS-n`), each with owner and status            | Lead                      | H+0:30, then statuses kept current                                     |
| [`docs/implementation-plan.md`](implementation-plan.md)     | Scope, roles, hour-by-hour plan, demo script, assumptions                                  | Lead                      | Done, then kept current                                                |
| [`docs/api.md`](api.md)                                     | Every API route: method, path, auth, query, body, response, errors                         | Whoever adds the route    | **In the same commit as the route**                                    |
| [`docs/data-model.md`](data-model.md)                       | Design decisions, flow and ER diagrams, relationship notes, hard rules                     | Whoever adds a migration  | **In the same commit as the migration**                                |
| [`docs/data-dictionary.md`](data-dictionary.md)             | Every table, column, constraint, index, view and enum. **Generated, never edited by hand** | Whoever adds a migration  | **In the same commit as the migration** (`npm run docs:dictionary`)    |
| [`docs/engineering-standards.md`](engineering-standards.md) | How we write code                                                                          | Lead                      | Done                                                                   |
| [`docs/naming-conventions.md`](naming-conventions.md)       | How we name things                                                                         | Lead                      | Done                                                                   |
| [`docs/journal/`](journal/README.md)                        | Append-only history of repository and database work                                        | Every contributor         | In the same pull request as each task                                  |
| [`CONTRIBUTING.md`](../CONTRIBUTING.md)                     | Branch, commit and pull request rules                                                      | Lead                      | Done                                                                   |
| `.env.example` in each app                                  | Every environment variable, with a placeholder and a comment                               | Whoever adds the variable | In the same commit as the variable                                     |

The journal is the only extra documentation folder. No separate design notes, meeting notes or changelog: git history records exact changes, and the journal records context.

## 2. When docs change

**Docs change in the same commit as the code they describe.** The reviewer checks this.

| You changed…                                         | Update…                                                                                                                 |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| An API route, its query, body, response or errors    | `docs/api.md`                                                                                                           |
| A migration (table, column, constraint, index, view) | Regenerate `docs/data-dictionary.md`; update `docs/data-model.md` (diagram, notes); `db/checks/` for a new hard rule    |
| An env var, script, dependency or setup step         | `README.md` → _Getting started_, and `.env.example`                                                                     |
| A shared component, hook or helper                   | Its file overview, and the table in [Engineering standards §3](engineering-standards.md#3-reusable-modules) if it's new |
| A requirement finished or dropped                    | `docs/requirements.md` → _Status_                                                                                       |
| Seed users or PINs                                   | `README.md` → _Demo logins_                                                                                             |
| A bug you won't fix today                            | `README.md` → _Known limitations_                                                                                       |
| An assumption confirmed or changed                   | `docs/implementation-plan.md` → _Assumptions_                                                                           |

A docs-only change uses the `docs` type: `docs(api): document booking clash errors`.

## 3. Writing style

- **Plain, short, direct English.** Active voice, present tense: "The API refuses the booking", not "The booking will be refused".
- **Commands are copy-paste ready.** Each command in its own code block, in the order to run them.
- **Use the brief's words** (booking, job card, khata, deposit) in docs, code and UI alike.
- **Tables** for repeated fields (routes, env vars, requirements); **numbered lists** for steps.
- **Link, don't repeat.** If another document explains it, link to that section.
- Sentence-case headings. No emojis in docs or commit messages.
- Every living document except the README starts with the metadata table (version, owner, last updated, related documents). Journal entries use the journal template instead.
- Relative links, so they work on GitHub.
- **No secrets, real phone numbers or personal data.** Demo phones use the `90000000xx` range.

## 4. README structure

1. **Title and one-line pitch**: what the app does and for whom.
2. **Problem**: the brief in two or three sentences, linking to `docs/requirements.md`.
3. **Demo video** link, once submitted.
4. **Features**: what works, each tied to its `PS-n`.
5. **Screenshots**: booking board, job card on a phone, a form with validation errors, owner dashboard, in `docs/screenshots/`.
6. **Tech stack**: a short table, linking to [Engineering standards §1](engineering-standards.md#1-stack).
7. **Why the database is the core**: the exclusion constraint, the views, the `check_constraints.sql` run.
8. **Getting started**: prerequisites, then numbered copy-paste steps from `git clone` to the app in the browser. Test them on a fresh clone before the final merge.
9. **Demo logins**: one per role.
10. **Project structure**: a short tree.
11. **API**: a link to `docs/api.md`.
12. **Known limitations**: an honest list.
13. **Team**: names, GitHub handles and the modules each person owned.

## 5. API documentation format

Each route in `docs/api.md` gets one entry:

```markdown
### GET /api/farmers

List farmers, newest first. **Auth:** office, owner. Refs: PS-2.

**Query**

| Param       | Type   | Rules                                |
| ----------- | ------ | ------------------------------------ |
| `page`      | number | Default 1                            |
| `pageSize`  | number | Default 20, at most 100              |
| `q`         | string | Name or phone, at least 2 characters |
| `villageId` | number | Optional                             |

**Response `200`:** `{ items: Farmer[], total, page, pageSize, pages }`

**Errors:** `400` bad query (`fields.pageSize`) · `401` not logged in · `403` wrong role
```

Write workflow actions the same way, and list every `409` with its `code` (`MACHINE_BUSY`, `TOOL_ALREADY_OUT`).

## 6. Data model documentation

`docs/data-dictionary.md` is generated from the migrated database (`npm run docs:dictionary`) and lists, for each table: purpose, columns (type, null, default, keys), rules, indexes and triggers, plus every view, enum and function. A new table needs a one-line purpose in `scripts/gen-data-dictionary.mjs`; the generator stops without one. `docs/data-model.md` keeps the data-flow and ER diagrams current and explains the design and the hard rules, each with the check that proves it.

## 7. Code-level documentation

Comments follow [Engineering standards §5](engineering-standards.md#5-comments): a short overview at the top of each file, _why_ comments, and `PS-n` tags on business rules. Shared components and helpers document their props or parameters with a one-line TSDoc comment each.

## 8. Final documentation check (before the final merge to `main`)

- [ ] README _Getting started_ works on a **fresh clone** (no `node_modules`, `.env` or database)
- [ ] Demo logins work
- [ ] Every `PS-n` has a final status
- [ ] `api.md` lists every route in `apps/api/src/modules/`
- [ ] `data-model.md` matches `db/migrations/`, and `data-dictionary.md` was regenerated
- [ ] Screenshots are current
- [ ] _Known limitations_ is honest; _Team_ is filled in
- [ ] `git ls-files | grep -E "\.env$"` prints nothing
