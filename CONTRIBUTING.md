# Contributing

| Field | Value |
|---|---|
| Version | 1.4 |
| Owner | Team lead (Jasil M) |
| Last updated | 19 December 2026 |
| Applies to | Every commit, branch and pull request in this repository, by every team member and every AI assistant |

This guide sets out how we branch, commit, push and open pull requests during the Odoo x Make-A-Ton final. It follows the organizers' rules from the previous round. Confirm them at kickoff and update this section if they change:

> - Your latest code must be in the **`main` branch**.
> - Every member pushes **at least once every hour**.
> - **Every member commits their own code.** Individual commits identify each member's contribution and affect the evaluation.
> - Commit messages must explain what was done.

Git hooks in [`.githooks/`](.githooks) check commit messages, block commits on `main` and `develop`, and check branch names and protected branches before every push. Turn them on once per clone: see [§8](#8-one-time-setup).

---

## Contents

1. [Branching](#1-branching)
2. [Push cadence](#2-push-cadence)
3. [Commit messages](#3-commit-messages)
4. [Commit hygiene](#4-commit-hygiene)
5. [Pull requests](#5-pull-requests)
6. [What the hooks enforce](#6-what-the-hooks-enforce)
7. [Quick reference](#7-quick-reference)
8. [One-time setup](#8-one-time-setup)
9. [When things go wrong](#9-when-things-go-wrong)

---

## 1. Branching

Work moves in one direction: **feature branch → `develop` → `main`**.

| Branch | Purpose | Rules |
|---|---|---|
| `main` | The finished code the evaluator reads | Changes only through a pull request **from `develop`**. No direct commits or pushes, and no pull requests from any other branch. |
| `develop` | Where the team's finished work comes together | Changes only through pull requests from feature branches. No direct commits or pushes. |
| `<type>/<short-description>` | One piece of work | Branch from `develop` and open the pull request back into `develop`. Merge it **within 60 minutes**, then **delete it**. |

GitHub enforces this as well as the hooks:

- Anyone on the team can open a pull request into `develop`. Only Jayasurya (`jsurya114`) and Jasil (`jasilmeledath`) review and merge it, and an approval counts only if one of them gives it ([`CODEOWNERS`](.github/CODEOWNERS)). The rule binds them too, so nobody merges their own work unreviewed.
- `main` takes only pull requests from `develop`, and only those two can merge them. GitHub can't stop someone else from opening such a pull request, but they can't merge it. The `pre-push` hook still refuses a direct push to `main` in every clone.
- Neither branch accepts force-pushes or deletion.
- Pull requests merge with **Create a merge commit**. Squash and rebase are switched off.

**Branch names** use a commit type, a slash and a short kebab-case description: `feat/booking-board`, `fix/deposit-refund-rounding`, `docs/api-bookings`. Only lowercase letters, digits and single hyphens. The `pre-push` hook refuses any other name.

The evaluator reads `main`, so:

- The lead opens a pull request from `develop` into `main` at every checkpoint in the [implementation plan](docs/implementation-plan.md#5-hour-by-hour), so `main` is never more than about an hour behind.
- **No branch except `main` and `develop` may exist 30 minutes before the end.** Every feature branch is merged and deleted by then.
- The final pull request from `develop` into `main` is merged before the deadline, with time to spare for the demo video.
- Never force-push `main` or `develop`, and never rebase or amend commits that are already on them.

**Repository settings (the repository owner does this once on GitHub):** protect `main` and `develop` with "Require a pull request before merging" and one approval, block force pushes and deletions, and allow only "Create a merge commit". The local hooks catch mistakes early; the GitHub settings are the real guard.

## 2. Push cadence

| Rule | Detail |
|---|---|
| Push **at least once every hour**, every member | Push your feature branch. Set a repeating 50-minute timer at the start. The organizers use pushes to track progress. |
| Commit **every 15 to 30 minutes** | Small commits are easier to review, revert and credit. |
| **Stay up to date** | `git fetch origin`, then `git merge origin/develop` on your feature branch, then `git push`. |
| A merge never breaks `develop` | `npm run check` passes and the app still starts after your pull request merges. Unfinished work stays behind a route nobody links to yet, rather than merging broken code. |
| Author identity is real | `git config user.name` and `user.email` match your own GitHub account. Commits made under someone else's name count for them, not you. |

At every checkpoint the lead runs `git fetch origin`, then `git log --remotes --since="1 hour ago" --format="%an"`, pings anyone who hasn't pushed, and opens the `develop` → `main` pull request.

---

## 3. Commit messages

We follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) plus the rules below. The evaluator reads `git log`, so every message says **what** changed and **why** without anyone opening the code.

### 3.1 Format

```text
<type>(<scope>): <subject>

<body: why the change is needed>

- <what changed, one bullet per notable change>

<footer: trailers>
```

Example:

```text
feat(bookings): reject a booking when the machine is already out

Two staff could promise the same tractor to two farmers during the
sowing rush.

- Create the booking and its schedule rows in one transaction
- Map Postgres 23P01 to 409 with the machine and the clashing time
- Show the clash as a toast on the booking board

Refs: PS-6
```

### 3.2 Type

| Type | Use for |
|---|---|
| `feat` | A new user-facing capability or behaviour |
| `fix` | A bug fix |
| `docs` | Documentation only |
| `style` | Formatting only (Prettier). No change in behaviour |
| `refactor` | Restructuring code without changing behaviour |
| `perf` | A performance improvement |
| `test` | Adding or correcting tests only |
| `build` | Build system, packaging or dependencies |
| `ci` | CI and hook configuration |
| `chore` | Maintenance that fits no other type (repo config, scripts) |
| `revert` | Reverting an earlier commit |

### 3.3 Scope

The scope names the part of the system a commit changes. It is **required** for `feat`, `fix`, `refactor`, `perf` and `test`, and optional for other types. Use exactly one scope. If a change spans several, it probably belongs in several commits.

The allowed scopes are listed in [`.githooks/scopes`](.githooks/scopes), one per line, and the hook reads that file.

| Group | Scopes |
|---|---|
| Apps and packages | `web`, `api`, `shared` |
| Cross-cutting | `auth`, `db`, `ui`, `validation`, `realtime`, `jobs`, `i18n`, `pwa`, `cache` |
| Repository | `deps`, `config`, `repo`, `readme`, `journal` |
| Domain modules | `staff`, `farmers`, `fields`, `requests`, `bookings`, `schedule`, `queue`, `machines`, `operators`, `job-cards`, `fuel`, `tools`, `maintenance`, `parts`, `billing`, `payments`, `khata`, `outbox`, `dashboard`, `reports` |

To add a scope, add a line to `.githooks/scopes` and to the table above in the same commit (`chore(repo): add subsidy scope`).

### 3.4 Header rules

| Rule | Correct | Incorrect |
|---|---|---|
| At most 72 characters (aim for about 50) | `fix(tools): charge late days separately` | A header that wraps in `git log --oneline` |
| Imperative mood: completes "If applied, this commit will …" | `add`, `fix`, `remove`, `rename` | `added`, `fixes`, `updating` |
| First word lowercase (acronyms such as API and SSE may stay uppercase) | `add SSE stream for the booking board` | `Add SSE stream…` |
| No full stop at the end | `… for operators` | `… for operators.` |
| Describe the change, not the activity | `reject stuck time above the meter reading` | `update`, `changes`, `final`, `done`, `wip` |
| Name the behaviour, not the file | `show field errors on the farmer form` | `edit FarmerForm.tsx` |

### 3.5 Body rules

- **Required** for `feat` and `fix`. Optional for other types when the header says it all.
- Leave **one blank line** after the header.
- **Explain why first**: the problem, the requirement or the context. The diff already shows how.
- Then list **what** changed, one bullet per notable change, each starting with an imperative verb.
- Mention anything a teammate must act on: "Run `npm run db:reset` after pulling", or "New env var `UPLOAD_DIR`".
- Wrap lines at **72 characters**. The hook rejects lines over 100 characters, except URLs.
- Plain English. No emojis, and no references to private chats.
- At hackathon pace, a one-line why and two or three bullets is enough.

### 3.6 Footer (trailers)

Trailers go at the end, after one blank line, one per line, in `Key: value` form.

| Trailer | When | Example |
|---|---|---|
| `Refs:` | The commit implements part of a requirement, or relates to an issue | `Refs: PS-6, #4` |
| `Closes:` | The commit completes a GitHub issue | `Closes: #4` |
| `BREAKING CHANGE:` | An API contract or the schema changes in a way teammates must adapt to | `BREAKING CHANGE: /api/bookings returns { items, nextCursor }` |
| `Co-authored-by:` | Someone else paired on the commit, or an AI assistant wrote part of it | `Co-authored-by: Name <email>` |

Requirement IDs (`PS-1`, `PS-2`, …) are listed in [docs/requirements.md](docs/requirements.md). Use them in `Refs:` so each commit traces back to the brief.

### 3.7 Breaking changes

Add `!` after the type or scope, **and** explain the break in a `BREAKING CHANGE:` trailer:

```text
feat(api)!: switch the outbox list to cursor pagination

Offset pages skipped and repeated rows while the worker kept adding
messages.

- Return { items, nextCursor } from GET /api/outbox
- Order by created_at and id, which the index already covers

BREAKING CHANGE: GET /api/outbox no longer accepts page.
```

### 3.8 Reverts

```text
revert: feat(queue): let staff reorder the queue by drag

This reverts commit 1a2b3c4d.

Dragging skipped the written-reason rule for queue overrides.
```

### 3.9 Messages we don't accept

| Message | Problem |
|---|---|
| `update` / `changes` / `final` / `done` / `wip` / `asdf` | Says nothing about the change |
| `Fixed bug` | No type or scope, past tense, and which bug? |
| `feat: stuff for bookings and billing` | Several changes in one commit, and vague |
| `feat(bookings): Added board.` | Past tense, capitalised, full stop, no body |
| `fix(ui): fix` | The subject repeats the type and explains nothing |

---

## 4. Commit hygiene

1. **One logical change per commit.** A feature, its docs and its journal entry belong together. An unrelated refactor or a formatting pass doesn't.
2. **Commit your own work.** Don't commit a teammate's changes from your machine. If you paired, add a `Co-authored-by:` trailer.
3. **`develop` and `main` always build and start.** Run `npm run check` before pushing.
4. **Never commit secrets**: `.env` files, keys, database passwords or JWT secrets. Commit `.env.example` with placeholder values.
5. **Never commit generated output**: `node_modules/`, `dist/`, `uploads/`, coverage, `.DS_Store`.
6. **Change code and docs together** ([Documentation Rules](docs/documentation-rules.md)).
7. **Don't bypass the hooks.** No `--no-verify`. If a hook rejects your message, fix the message.

---

## 5. Pull requests

All work reaches `develop` and `main` through pull requests.

- **Target:** feature branches target `develop`. Only `develop` targets `main`.
- **Title:** the commit header format, `<type>(<scope>): <subject>`, at most 72 characters.
- **Description:** fill in [the template](.github/pull_request_template.md): what changed, why (with `PS-n`), how you tested it, whether it's AI-assisted, docs updated, and limitations.
- **Size:** about 300 changed lines or fewer, excluding generated types and lockfiles. Anything bigger is split.
- **Review:** one teammate approves, within **15 minutes** of being asked. The reviewer checks out the branch, runs `npm run check`, and tries the feature in the browser. A reviewer asks for changes when the code duplicates an existing helper or component, skips pagination on a list, or breaks the UI rules in [Engineering Standards](docs/engineering-standards.md).
- **Merge method:** **"Create a merge commit"**, for both kinds of pull request. It keeps every person's commits and authorship, which Odoo scores. Never "Squash and merge" (it merges several people's commits into one) or "Rebase and merge" (it rewrites commits, so `develop` and `main` drift apart).
- **After merging:** delete the feature branch straight away. Never delete `develop`.
- **Conflicts:** the author resolves them on the feature branch by merging `origin/develop` into it, never on `develop`.

---

## 6. What the hooks enforce

| Hook | Checks | On failure |
|---|---|---|
| `commit-msg` | Type, scope from `.githooks/scopes`, header length and mood, blank line, body for `feat` and `fix`, line length, breaking-change and revert trailers | The commit is refused with the reasons; your staged changes stay |
| `pre-commit` | You are not committing directly on `main` or `develop` | The commit is refused; create a feature branch |
| `pre-push` | Branch name is `<type>/<kebab-case>`; no direct push to `main`; no direct push to an existing `develop`; `npm run check` passes once the workspace defines it | The push is refused with the reason |

The only direct push the hooks allow to a protected branch is creating `develop` on GitHub the first time.

### What CI enforces

Hooks only run in clones that turned them on, so GitHub Actions repeats the checks on every pull request and every merge ([`ci.yml`](.github/workflows/ci.yml)). Merge only when every job is green.

| Job | Checks | Run it locally |
|---|---|---|
| Repository rules | Source and target branch, title, commit messages, no forbidden files, journal entry and numbering, migrations that continue the numbering and never change, `data-model.md` updated with the schema | The scripts in [`scripts/ci/`](scripts/ci); `scripts/ci/test.sh` proves they refuse what they should |
| Types, tests and build | `npm ci`, `npm run check`, and the build once a workspace has one | `npm run check` |
| Database rules | Migrations and seeds apply to an empty PostgreSQL 15, and every hard rule passes | `PGDATABASE=<empty database> scripts/ci/check-database.sh` |
| Deliver the build | On `main` only, after the other jobs pass: saves the tested code and build as a download on the workflow run | |

- A pull request that conflicts with `develop` gets no CI run. Merge `origin/develop` into it first.
- Two open pull requests can each pass and still clash on a journal or migration number. After one merges, update the other from `develop` so CI checks it again.
- The forbidden-file check looks at file names only (`.env`, `node_modules`, `dist`, `uploads`). It does not read contents, so it won't find a password written into ordinary code or `.env.example`. The reviewer looks for that.
- CI can't judge design, duplication, UI quality or clear messages. The reviewer still does.

---

## 7. Quick reference

```text
<type>(<scope>): <subject>          ≤ 72 chars, imperative, lowercase, no full stop
                                    (blank line)
Why the change is needed.           required for feat and fix
                                    (blank line)
- What changed                      one bullet per notable change
                                    (blank line)
Refs: PS-6                          trailers

types    feat fix docs style refactor perf test build ci chore revert
scopes   .githooks/scopes
branch   <type>/<kebab-case>         feat/booking-board

start    git switch develop → git pull → git switch -c feat/<name>
loop     commit → git push -u origin feat/<name>     (at least every 60 min)
finish   pull request into develop → merge commit → delete the branch
flow     feature branch → develop → main             (pull requests only)
```

---

## 8. One-time setup

Run these once in your clone:

```bash
git config user.name "Your Name"
```

```bash
git config user.email "the-email-on-your-github-account@example.com"
```

```bash
git config core.hooksPath .githooks
```

```bash
git config commit.template .gitmessage
```

```bash
git config pull.rebase true
```

- `user.name` and `user.email` credit your commits to you on GitHub.
- `core.hooksPath` turns on the hooks in [§6](#6-what-the-hooks-enforce).
- `commit.template` pre-fills your editor when you run `git commit` without `-m`.
- `pull.rebase` makes `git pull` rebase your unpushed local commits instead of adding merge commits.

### Database

PostgreSQL 15 with `psql` on your PATH. Create an empty database and point `DATABASE_URL` at it (the default is `postgres://localhost:5432/agri_rental`):

```bash
createdb agri_rental
```

```bash
npm run db:reset
```

- `npm run db:migrate` applies new files from `db/migrations/` in order and records them in `schema_migration`.
- `npm run db:seed` applies new files from `db/seeds/`.
- `npm run db:reset` drops everything, then migrates and seeds.
- `npm run db:check` runs `db/checks/check_constraints.sql`, which rolls back.
- `npm run db:types` regenerates `packages/shared/src/db-types.ts`. Commit it with any migration.

To check a message without committing:

```bash
printf 'feat(bookings): add booking board\n\nWhy.\n\n- What\n' > /tmp/msg && .githooks/commit-msg /tmp/msg && echo OK
```

---

## 9. When things go wrong

| Problem | Fix |
|---|---|
| `git push` rejected (non-fast-forward) | `git pull --rebase`, resolve any conflicts, then `git push`. Never `--force`. |
| Push refused for the branch name | `git branch -m <type>/<kebab-case>`, then push again. |
| Committed on `develop` by mistake (not pushed) | `git switch -c feat/<name>` (keeps the commit), then `git switch develop` and `git reset --hard origin/develop`. |
| Merge conflict from `develop` | Edit the conflicted files, `git add <file>`, then `git commit`. If you're lost, `git merge --abort` and ask the lead. |
| Hook rejected your message | Read the reasons, fix the message and commit again. |
| Typo in the last commit message, **not pushed yet** | `git commit --amend` |
| Typo in a commit that's **already pushed** | Leave it. Don't rewrite pushed history. |
| CI rejects a commit message you already pushed | An exception to the row above: reword it on **your own feature branch**, then `git push --force-with-lease`. Never on `develop` or `main`. |
| Committed a secret | Tell the lead **straight away**. Rotate the secret. If the branch isn't merged yet, drop the commit from it and `git push --force-with-lease`, because deleting the file leaves it in the history. If it's merged, remove it in a new commit. |
| Broke `develop` or `main` | Fix it right away on a new branch, or `git revert <sha>`, and open a pull request. Tell the team. |
