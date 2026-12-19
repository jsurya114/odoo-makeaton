# Dharti Agri Rentals

Agri Equipment Rental Management System for **Dharti Agri Rentals**, built for the Odoo Make-A-Ton final.

The system runs the business end to end: a farmer's first call before the monsoon, scheduling tractors and operators, job cards from the field, tool rentals, billing and the khata (credit ledger), up to the owner's season dashboard after harvest.

## Contents

- [The hackathon](#the-hackathon)
- [The problem](#the-problem)
- [The team](#the-team)
- [What we are building](#what-we-are-building)
- [Technology](#technology)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [How we work](#how-we-work)
- [Documentation](#documentation)

## The hackathon

|                     |                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| Event               | Odoo Make-A-Ton, final round                                                                      |
| Date                | 19 December 2026                                                                                  |
| Field               | 77 competing teams                                                                                |
| Chosen problem      | Agri Equipment Rental Management System                                                           |
| Client in the brief | Dharti Agri Rentals, near Indore                                                                  |
| Judged on           | A working, demonstrable system that meets the brief, and the quality of the engineering behind it |

## The problem

Dharti Agri Rentals serves about **1,200 farmers in 40 villages** from a fleet of 8 tractors, 5 seed drills, 2 combine harvesters, 2 straw reapers, small tools and 10 operators. The brief follows one farming year and asks for software that handles each stage:

| Stage in the brief         | What the system must do                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calls before the monsoon   | Capture requests from calls, missed calls and WhatsApp voice notes; keep farmer, village and field records; accept bigha or acres; confirm in Hindi           |
| After the 100 mm rain      | Show machine and operator availability including travel; keep a fair, visible queue; handle leave; reschedule when weather changes                            |
| Stuck in the black soil    | Record work from the operator's phone with meter readings and a finished-field photo; bill from the confirmed job; exclude explained stuck time; track diesel |
| Whitefly in August         | Check tools out and in with condition; calculate late fees and settle deposits against damage; chase overdue tools                                            |
| The wheat harvest in March | Schedule harvesters and straw reapers; keep stock of spare parts and service machines by engine hours                                                         |
| After the sale             | Bill and collect payments, run the khata, and give the owner profit and utilisation by machine                                                                |

Rates in the brief: Tractor + Rotavator ₹1,000 per hour, Seed Drill ₹900 per acre, Harvester ₹2,000 per acre, Small Tools ₹300 per day with a ₹1,000 deposit.

Every requirement has a stable ID (PS-1 onwards) in [docs/requirements.md](docs/requirements.md), so commits, reviews and the demo can be checked against the same list.

## The team

| Member                  | Role        | GitHub                                                 | Owns                                                                                                        |
| ----------------------- | ----------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| **Jasil Meledath**      | Team Lead   | [@jasilmeledath](https://github.com/jasilmeledath)     | API skeleton and auth, booking engine and fair queue, booking board, rescheduling                           |
| **Jayasoorya Suryadas** | Team Member | [@jsurya114](https://github.com/jsurya114)             | Farmers and fields, request inbox and outbox, operator phone screen, offline drafts, continuous integration |
| **Manoj PN**            | Team Member | [@manojpnarayanan](https://github.com/manojpnarayanan) | Database migrations and tooling, seed data, workshop, owner dashboard                                       |
| **Yadhu Krishna**       | Team Member | [@Yadh-Krishna](https://github.com/Yadh-Krishna)       | React shell and shared components, tools desk, billing and khata                                            |

The task list and checkpoints are in [issue #18](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/18).

## What we are building

The design rule is that **the database refuses what the business must never allow**, so a bug in the application cannot double-book a machine or an operator, or break the evidence rules for a job. Money is calculated by the database from the confirmed job, not typed in.

- One machine is never promised to two farmers at once, and a machine cannot be booked past its service interval: hours run plus hours already booked must fit, and the check holds even when two staff book at once.
- One operator is never in two places at once, and leave blocks booking.
- A booking can only use the farmer's own field, and a queue jump needs a written reason and a staff name.
- A job is confirmed only with meter readings and a finished-field photo.
- A tool is with one farmer at a time, and late fees and deposit settlement are calculated from the records.

The schema has tables, views and a script that proves every hard rule against a real database. See the [data model and entity relationship diagram](docs/data-model.md#entity-relationship-diagram) and the [data dictionary](docs/data-dictionary.md) for every table and column.

## Technology

| Layer    | Choice                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------ |
| Database | PostgreSQL 15, plain numbered SQL migrations, Kysely with generated types                                          |
| API      | Node.js 22, Express 5, TypeScript (strict), Zod, pg-boss for jobs                                                  |
| Web      | React 19, Vite, TanStack Query, Tailwind CSS 4, shadcn/ui, react-i18next (Hindi and English), installable as a PWA |
| Shared   | `packages/shared`: validation schemas, enums and pagination contracts used by both API and web                     |
| Quality  | Vitest, ESLint, Prettier, Conventional Commits enforced by git hooks                                               |

The reasons for each choice are in [Implementation plan §2](docs/implementation-plan.md#2-stack) and [Engineering standards](docs/engineering-standards.md).

## Repository layout

```text
apps/api/           Express API: sign-in, roles, live events and one module per feature area
apps/web/           React application: sign-in, shell, and the feature screens built so far
packages/shared/    Shared schemas, enums, pagination and formatting
db/migrations/      Numbered SQL migrations, the source of truth for the schema
db/seeds/           Reference data and assumptions
db/checks/          Script that proves the database rules
docs/               Requirements, plan, standards, data model, journal
.githooks/          Commit, branch and push rules
```

## Tech stack

The web shell uses React 19, Vite, TypeScript, React Router, TanStack Query, Tailwind CSS 4, shared Zod schemas, react-hook-form and react-i18next. The full stack and implementation rules are in [engineering standards](docs/engineering-standards.md#1-stack).

## Getting started

Requirements: Node.js 22.12 or later, npm and PostgreSQL 15.

```bash
git clone https://github.com/odoo-makeaton/agri-rental-mgmt.git
cd agri-rental-mgmt
git config core.hooksPath .githooks
npm install
```

Run repository checks:

```sh
npm run check
```

`npm run check` checks formatting, lint and types, runs every workspace's tests and builds the web app.

Start the API in one terminal after setting up `apps/api/.env` from
[`apps/api/.env.example`](apps/api/.env.example):

```bash
npm run dev --workspace @dharti/api
```

Start the web app in another terminal:

```bash
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to the API at `http://localhost:4000`; the login screen uses `/api/auth/login` and `/api/auth/me`.

### Database

Create an empty local database, then apply the migrations and the seeds in order:

```bash
createdb agri_rental
```

```bash
for f in db/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d agri_rental -f "$f"; done
```

```bash
for f in db/seeds/*.sql; do psql -v ON_ERROR_STOP=1 -d agri_rental -f "$f"; done
```

Prove the database rules. Every line should say `PASS` and none `FAIL`:

```bash
psql -d agri_rental -f db/checks/check_constraints.sql
```

[CONTRIBUTING.md §8](CONTRIBUTING.md) covers the git hooks and commit template.

## How we work

- Branches: `feature → develop → main`. Nobody commits to `develop` or `main` directly; the hooks block it.
- Branch names are `<type>/<kebab-case>`, for example `feat/machine-service-budget`.
- Commits follow Conventional Commits with a scope, for example `feat(db): ...`.
- Every change goes through a pull request with at least one review and a merge commit.
- Docs change in the same commit as the code they describe, and every working session adds a [journal](docs/journal/README.md) entry.

The full rules are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

| Document                                               | Purpose                                                    |
| ------------------------------------------------------ | ---------------------------------------------------------- |
| [Requirements](docs/requirements.md)                   | The brief as traceable requirements with owners and status |
| [Implementation plan](docs/implementation-plan.md)     | Scope, stack, schedule, demo script                        |
| [Data model](docs/data-model.md)                       | The design, rules and entity relationship diagram          |
| [Data dictionary](docs/data-dictionary.md)             | Every table, column, constraint, index, view and enum      |
| [Engineering standards](docs/engineering-standards.md) | Coding, API, caching, pagination, UI and testing rules     |
| [Naming conventions](docs/naming-conventions.md)       | Names for tables, constraints, files and routes            |
| [Documentation rules](docs/documentation-rules.md)     | What to document and when                                  |
| [API reference](docs/api.md)                           | Endpoints, as they are built                               |
| [Journal](docs/journal/README.md)                      | Decisions and results from each working session            |
