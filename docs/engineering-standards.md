# Engineering standards

| Field             | Value                                                                                                                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version           | 1.2                                                                                                                                                                                 |
| Owner             | Team lead (Jasil M)                                                                                                                                                                 |
| Last updated      | 19 December 2026                                                                                                                                                                    |
| Related documents | [CONTRIBUTING.md](../CONTRIBUTING.md) · [Naming conventions](naming-conventions.md) · [Documentation rules](documentation-rules.md) · [Implementation plan](implementation-plan.md) |

How we write code for Dharti Agri Rentals. This document is the source of truth for implementation rules. If another document or an AI suggestion disagrees with it, this document wins; raise the conflict with the lead and fix the other document.

Odoo judges database design most, then coding standards, logic, modularity, frontend design, performance, scalability, security, usability and debugging. Every rule below serves one of those.

---

## Contents

1. [Stack](#1-stack)
2. [Repository structure](#2-repository-structure)
3. [Reusable modules](#3-reusable-modules)
4. [Coding standard](#4-coding-standard)
5. [Comments](#5-comments)
6. [Backend and API](#6-backend-and-api)
7. [Pagination, search and filters](#7-pagination-search-and-filters)
8. [Caching](#8-caching)
9. [Database](#9-database)
10. [Validation](#10-validation)
11. [User interface](#11-user-interface)
12. [Security](#12-security)
13. [AI-assisted code](#13-ai-assisted-code)
14. [Testing and debugging](#14-testing-and-debugging)
15. [Scope: no overkill](#15-scope-no-overkill)
16. [Definition of done](#16-definition-of-done)
17. [Work journal](#17-work-journal)

---

## 1. Stack

PostgreSQL is the core of the application. It enforces the rules that must never break (no double booking, one open checkout per tool, valid job cards), calculates the money in views, and announces changes. The API and the screens are thin layers around it.

| Layer                | Choice                                                              | Why                                                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database             | PostgreSQL 15, **local**                                            | Exclusion constraints, check constraints and views. Odoo asks for a local database and no backend-as-a-service.                                                                                                             |
| Schema               | Numbered SQL files in `db/migrations/`, run by `npm run db:migrate` | The schema stays readable SQL; no ORM can express our exclusion constraints                                                                                                                                                 |
| Queries              | Kysely + kysely-codegen                                             | Typed SQL against our tables and views, and the real Postgres error codes reach our error handler                                                                                                                           |
| API                  | Node 22, Express 5, TypeScript (strict)                             | Thin and familiar                                                                                                                                                                                                           |
| Dependency injection | Inversify (with `reflect-metadata`)                                 | Approved by the lead for the final round: services get their `db`, notifier and other collaborators from one container per module, which keeps wiring in one place and lets tests bind fakes. See [§4](#4-coding-standard). |
| Validation           | Zod schemas in `packages/shared`, used by the API and the forms     | One rule, one message, both sides                                                                                                                                                                                           |
| Jobs                 | pg-boss                                                             | Reminders, overdue tools, service due and the outbox sender, with retries, inside Postgres                                                                                                                                  |
| Live updates         | Postgres `LISTEN/NOTIFY` → Server-Sent Events                       | Every open booking board updates within a second; one-way, so no WebSocket server                                                                                                                                           |
| Auth                 | bcrypt, JWT in an httpOnly cookie                                   | Staff use a password; operators use phone and PIN; farmers never log in                                                                                                                                                     |
| Files                | multer to a local `uploads/` folder                                 | Job card photos without a cloud service                                                                                                                                                                                     |
| Web                  | React 19, Vite, TypeScript, React Router                            | One app for staff, owner and operators                                                                                                                                                                                      |
| Server state         | TanStack Query                                                      | The client cache, refreshed by SSE events ([§8](#8-caching))                                                                                                                                                                |
| UI                   | Tailwind 4, shadcn/ui, Recharts                                     | Consistent, accessible parts we own in the repo                                                                                                                                                                             |
| Forms                | react-hook-form + Zod resolver                                      | Shared schemas give identical messages                                                                                                                                                                                      |
| Languages            | react-i18next, Noto Sans Devanagari via `@fontsource`               | Hindi and English, with no font CDN                                                                                                                                                                                         |
| Operator phone       | PWA (vite-plugin-pwa); Dexie drafts as stretch                      | Installs from the browser and opens on a weak signal                                                                                                                                                                        |
| Messages             | `notification_outbox` table and an outbox screen                    | No SMS, WhatsApp or telephony APIs                                                                                                                                                                                          |
| Bills                | HTML print pages                                                    | The browser shapes Hindi correctly; PDF libraries don't                                                                                                                                                                     |
| Tests                | Vitest, plus `db/checks/check_constraints.sql`                      | Money and booking rules are proven                                                                                                                                                                                          |
| Style                | ESLint + Prettier                                                   | One code style                                                                                                                                                                                                              |
| CI and delivery      | GitHub Actions, on the GitHub we already use                        | Every pull request meets the same rules ([CONTRIBUTING.md §6](../CONTRIBUTING.md#what-ci-enforces)). No deployment, because we don't host the app.                                                                          |

Adding a dependency that isn't listed here needs the lead's approval in the pull request, with a one-line reason why a small helper of our own wouldn't do.

## 2. Repository structure

```text
apps/
  api/
    src/
      modules/<module>/
        <module>.routes.ts     HTTP only: guards, validation, calling the service
        <module>.service.ts    business rules; the only code other modules may call
        <module>.queries.ts    Kysely queries for this module's tables
      lib/                     db, http-error, pagination, cache, sse, jobs, logger
      middleware/              auth, validate, error handler, request log
      app.ts                   app setup and route mounting only
      server.ts                start-up only
  web/
    src/
      components/ui/           shadcn/ui primitives (generated, then owned by us)
      components/common/       our shared building blocks (see §3)
      features/<module>/
        <module>.api.ts        query keys, query and mutation hooks
        pages/                 one file per route
        components/            parts used only by this module
      lib/                     api client, query client, sse, i18n, format, auth
      locales/hi.json, en.json
      index.css                theme tokens under @theme
packages/
  shared/
    src/
      schemas/<module>.ts      Zod schemas shared by api and web
      enums.ts                 enum values, mirroring the database enums
      pagination.ts            list query and page response schemas
      format.ts                money, area, date and phone helpers
db/
  migrations/                  0001_initial_schema.sql, 0002_….sql
  seeds/                       reference data, then demo data
  checks/                      check_constraints.sql
docs/                          the documents listed in docs/README.md
scripts/ci/                    one script per repository rule, run by CI and by hand
```

**Modules match the business:** `farmers`, `fields`, `requests`, `bookings`, `schedule`, `queue`, `machines`, `operators`, `job-cards`, `fuel`, `tools`, `maintenance`, `parts`, `billing`, `payments`, `khata`, `outbox`, `dashboard`, `reports`, `auth`, `staff`. Each member owns whole modules end to end (route, service, queries, schema, page), so everyone's commits stay in separate files.

**One module never writes to another module's tables.** It calls that module's service. A booking that needs a rate calls `billing.service.getRate()`; it doesn't query `rate_card` itself. Reading through a shared view is fine.

## 3. Reusable modules

Build once, use everywhere. Judges score modularity, and reuse is also how four people finish nine screens in one day.

**Rules**

1. **Look before you write.** Before writing a helper, hook or component, check `packages/shared`, `apps/api/src/lib`, `apps/web/src/lib` and `components/common`. If something close exists, extend it.
2. **Rule of two.** The second time the same logic or markup appears, move it to the shared place in the same pull request. Reviewers reject copy-pasted blocks.
3. **Shared code is generic.** A shared piece takes props or parameters and knows nothing about one module. `DataTable` takes columns; it doesn't know what a booking is.
4. **One home per concern.** Each kind of logic lives in exactly one place:

   | Concern                                               | Lives in                                        | Used by                              |
   | ----------------------------------------------------- | ----------------------------------------------- | ------------------------------------ |
   | Input rules and messages                              | `packages/shared/src/schemas/`                  | API `validate()` and web forms       |
   | Enum values                                           | `packages/shared/src/enums.ts`                  | API, web, filters, badges            |
   | Money, area, date and phone formatting; bigha to acre | `packages/shared/src/format.ts`                 | API responses, web, print pages      |
   | List query and page shape                             | `packages/shared/src/pagination.ts`             | Every list route and every table     |
   | Business rules                                        | `<module>.service.ts`                           | Routes, jobs, other modules          |
   | Database errors → HTTP                                | `apps/api/src/middleware/error-handler.ts`      | Every route                          |
   | HTTP calls, auth cookie, error parsing                | `apps/web/src/lib/api-client.ts`                | Every `<module>.api.ts`              |
   | Query keys                                            | the `<module>Keys` factory in `<module>.api.ts` | Queries, mutations, SSE invalidation |

5. **Small, single-purpose files.** A service function does one business action. A page stays under about 200 lines; larger sections become components.
6. **Same shape everywhere.** Every module has the same three API files and the same web folders, so anyone can work in anyone's module.

**Shared web building blocks** (`components/common/`). Use these on every screen rather than restyling:

| Component                              | Purpose                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| `AppShell`                             | Sidebar on desktop, top bar and menu on mobile, role-based menu, language switch      |
| `RequireScreen`                        | Route guard: sends a role that may not open a screen to its home (`SCREEN_ROLES`)     |
| `PageHeader`                           | Title, breadcrumb, the page's one primary action                                      |
| `DataTable`                            | Column config, sorting, row actions, loading skeleton, empty state, horizontal scroll |
| `Pagination` / `LoadMore`              | Offset pages and cursor lists ([§7](#7-pagination-search-and-filters))                |
| `FilterBar` + `SearchInput`            | Filters bound to URL search params; debounced search                                  |
| `FormField`                            | Label, input, hint and the field's error message                                      |
| `CheckboxField`                        | Labelled on/off choice, such as "only due" above a list                               |
| `MoneyText`, `AreaText`, `DateText`    | Formatted values with tabular numbers                                                 |
| `StatusBadge`                          | One colour per status, driven by the shared enums                                     |
| `EmptyState`, `ErrorState`, `Skeleton` | The three states every data screen needs                                              |
| `ConfirmDialog`                        | Confirmation before anything destructive or irreversible                              |
| `PrintLayout`                          | Bills, deposit slips and receipts                                                     |

**Shared API helpers** (`apps/api/src/lib/`): `db` (Kysely instance), `HttpError`, `validate(schema)`, `paginate()` and `paginateByCursor()`, `withTransaction()`, `ttlCache`, `publish()` for NOTIFY, `enqueue()` for pg-boss, and `audit()` for the audit log.

## 4. Coding standard

**All code**

- TypeScript `strict`. No `any`; use `unknown` and narrow it. No `@ts-ignore` without a comment explaining why.
- Small functions with one job and names that say what they do ([Naming conventions](naming-conventions.md)).
- Named constants, not magic values: `MAX_PAGE_SIZE`, `LATE_FEE_PER_DAY`.
- Handle every error path. No empty `catch {}`. Every failed request shows the user a message.
- `const` by default, `async`/`await`, strict equality only, ES modules.
- Prettier formats everything. Formatting-only changes go in their own `style` commit.
- No `console.log` in committed code. The API logs through `lib/logger.ts`.

**Money and dates**

- Money is `numeric(12,2)` in the database and is **calculated in SQL** (views and queries), never with JavaScript floats. The API sends money as a decimal string (`"1000.00"`), and the web formats it with `formatMoney()` as `₹1,000`.
- Moments are `timestamptz`; calendar dates are `date`. The business runs in IST: display with `Asia/Kolkata`, and use `today()` from `format.ts`, never a bare `new Date()`, for business dates.
- Area is stored in acres. The UI accepts bigha too and converts with the district's `acres_per_bigha`, through `toAcres()`.

**React**

- Function components and hooks only. One page component per route.
- Server data lives in TanStack Query, never copied into `useState`. URL search params hold list filters, so a refresh keeps them.
- Stable `key`s from record IDs, never array indexes.

**SOLID**

These five principles are how we read the structure above. Each row names the rule in this document that already applies it and the question a reviewer asks.

| Principle                 | What it means here                                                                                                                                                                                                                                                                                                                                                | Reviewer asks                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **S**ingle responsibility | A route handles HTTP, a service function does one business action, a queries file holds the SQL ([§2](#2-repository-structure), [§6](#6-backend-and-api)). A component renders one thing, and a page over about 200 lines is split ([§3](#3-reusable-modules)).                                                                                                   | Can you say what this function or file does without the word "and"?                           |
| **O**pen/closed           | Add behaviour with data, not by editing shared code. A new column is a `DataTable` column config, a new status is an enum value that `StatusBadge` reads, a new database rule is one entry in the error handler's constraint table ([§6](#6-backend-and-api)), and a new list reuses `listQuerySchema` and `paginate()` ([§7](#7-pagination-search-and-filters)). | Did this feature need a change to the logic of a shared helper or component?                  |
| **L**iskov substitution   | Things that share a contract behave the same way. Every offset list returns `{ items, total, page, pageSize, pages }` and every cursor list `{ items, nextCursor }`, so `Pagination` and `LoadMore` work on any of them. Every failure reaches the client through `HttpError` in the one error format. A route never returns a special shape for one case.        | Could code written for one list, error or status handle another without knowing which it got? |
| **I**nterface segregation | Depend on as little as you use. A component or helper takes the few props it needs, not a whole record. Schemas are per action (`bookingCreateSchema`, not one schema for create, edit and filter). A service exports only what other modules call, and a query selects only the columns the screen needs ([§9](#9-database)).                                    | Does the caller pass in or import more than it uses?                                          |
| **D**ependency inversion  | Business rules depend on our helpers, not on libraries. Services use `db`, `withTransaction()`, `publish()`, `enqueue()` and `audit()` from `lib/`, and web modules call the API through `api-client.ts`. A module reaches another module only through its service ([§2](#2-repository-structure)). Replacing a library then changes one file.                    | Does a service or component import a third-party client directly?                             |

SOLID does not mean more layers. [§15](#15-scope-no-overkill) still applies: no interfaces for their own sake and no factories. We **do** use a dependency-injection container, **Inversify**, approved by the lead for the final round:

- Each module has one composition root (`<module>.container.ts`) that binds its repository, service and the shared `db`, notifier and `audit()` helpers. Routes ask the container for the service; nothing else calls `container.get`.
- Bind classes by a typed token defined next to the interface (`TYPES.PaymentRepository`), never by a bare string. Tests bind fakes in a fresh container, not by mocking modules.
- Keep `reflect-metadata` imported once, at the top of `server.ts` and the test setup. Do not add decorators outside the injectable classes.
- Modules already written as plain functions stay as they are. New code may use either style, but one module never mixes both.
- A plain function with a parameter is still enough when a module has no collaborators to wire.

## 5. Comments

- Comment the **why**, not the what.
- Every source file starts with a one-to-three-line overview. No author names or dates; git records those.

  ```ts
  // Booking creation (PS-6). Writes the booking and its machine and operator
  // schedule rows in one transaction, so the exclusion constraints decide clashes.
  ```

- Tag business rules with their requirement ID: `// PS-14: stuck time is not billed`.
- No commented-out code. `TODO` only with an ID (`TODO(PS-20): …`), and none left at the feature freeze.

## 6. Backend and API

**Request flow:** route → `requireAuth` → `requireRole` → `validate(schema)` → handler → service → queries. Handlers are a few lines; rules live in the service.

- REST and JSON under `/api`. Plural kebab-case nouns; verbs only for workflow actions (`POST /api/bookings/:id/cancel`).
- **Status codes:** `200`, `201` created, `204` deleted, `400` validation, `401` not logged in, `403` not allowed, `404` not found or not yours, `409` conflict with the current state, `500` unexpected.
- **One error format:**

  ```json
  { "error": "TR-01 is already booked from 06:00 to 09:00", "code": "MACHINE_BUSY", "fields": {} }
  ```

  `fields` appears only for validation errors. Raw database errors and stack traces never reach the client.

- **The error handler maps Postgres codes once:**

  | Postgres code | Meaning                                                | HTTP | Message                                             |
  | ------------- | ------------------------------------------------------ | ---- | --------------------------------------------------- |
  | `23P01`       | Exclusion: machine or operator already booked          | 409  | Names the machine or operator and the clashing time |
  | `23505`       | Unique: tool already out, phone already used           | 409  | Per field                                           |
  | `23503`       | Foreign key: wrong field, role or record               | 400  | Per field                                           |
  | `23514`       | Check: missing reason, bad phone, downtime above meter | 400  | Per field, from the constraint name                 |

  One `23514` is a clash, not bad input: `machine_within_service_hours` (migration 0003) returns `409` with code `MACHINE_SERVICE_DUE` and the database's message ("TR-03 has 1 h left before its service; this job needs 3 h").
  Each constraint name maps to a message in one table in the error handler, so `override_is_explained` becomes "Give a reason for moving this farmer up the queue".

- Throw `new HttpError(status, message, fields?)`. Express 5 forwards async errors, so no `try`/`catch` in routes.
- **Multi-step writes run in one transaction** through `withTransaction()`. A booking, its schedule rows, its outbox message and its audit row commit together or not at all.
- **After a write**, the service calls `publish(channel, payload)` so open screens refresh ([§8](#8-caching)).
- Business rules live on the server. The client hides what a role can't do; the server refuses it.
- Every route is documented in [api.md](api.md) in the same commit.

## 7. Pagination, search and filters

**Every list endpoint is paginated. No endpoint returns an unbounded list.**

| Kind            | Use for                                                                               | Request                                           | Response                                  |
| --------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------- |
| Offset          | Staff tables a person pages through: farmers, machines, tools, bills, dues by village | `?page=1&pageSize=20`                             | `{ items, total, page, pageSize, pages }` |
| Cursor (keyset) | Feeds that keep growing while you read: outbox, audit log, payments, job cards        | `?limit=20&cursor=<opaque>`                       | `{ items, nextCursor }`                   |
| Date window     | The booking board and calendars                                                       | `?from=2026-06-20&to=2026-06-22` (at most 7 days) | `{ items }` for that window               |

- `pageSize` and `limit` default to **20** and are capped at **100** (`MAX_PAGE_SIZE`). The shared `listQuerySchema` enforces this; requests over the cap get `400`.
- Sorting is always **stable**: the requested column plus `id` as a tie-breaker. Sort columns are whitelisted per route; never put a user's text into `ORDER BY`.
- Cursor pages use `WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC`, backed by an index on those columns. They don't skip or repeat rows while new ones arrive.
- Offset `total` comes from a `count(*)` on the same filters in the same query function. For lists that may grow large, return `total` only on the first page.
- **Search** uses the `pg_trgm` index (`farmer.full_name`, village names) with `ILIKE` or similarity. The web debounces search input by **300 ms** and needs at least 2 characters.
- **Filters** live in URL search params (`?villageId=12&status=new`), so links and refreshes keep them. `FilterBar` reads and writes them.
- Every filter and sort column has a supporting index; check new list queries with `EXPLAIN ANALYZE` on seeded data.
- The web uses `Pagination` for offset lists and `LoadMore` (TanStack `useInfiniteQuery`) for cursor lists, with `placeholderData: keepPreviousData` so the table doesn't flash while the next page loads.

## 8. Caching

The database is the single source of truth. Caching makes screens fast without ever showing a wrong number for money or a wrong slot on the board.

**Client (TanStack Query is the cache)**

| Data class               | Examples                                                 | `staleTime`           | Refreshed by                    |
| ------------------------ | -------------------------------------------------------- | --------------------- | ------------------------------- |
| Reference data           | Services, rate cards, villages, machine types, templates | 30 minutes            | Invalidation when staff edit it |
| Operational lists        | Farmers, tools, bills, dues                              | 30 seconds            | Mutations and SSE events        |
| Live data                | Booking board, queue, today's jobs, outbox               | 0 (always revalidate) | SSE events                      |
| Money on a detail screen | Farmer balance, bill totals                              | 0                     | Mutations and SSE events        |

- Every module exports a **query key factory** (`bookingKeys.all`, `bookingKeys.list(filters)`, `bookingKeys.detail(id)`). Never write key arrays by hand in components.
- **Mutations invalidate exactly the keys they affect**, through the factory. Never `invalidateQueries()` with no key.
- **SSE drives invalidation.** `lib/sse.ts` listens to `/api/events` and maps each event (`schedule.changed`, `queue.changed`, `payment.recorded`) to the keys it invalidates. No screen polls.
- Use optimistic updates only where a rollback is harmless (marking an outbox message read). Never for bookings or money: wait for the server's answer.
- `refetchOnWindowFocus` stays on for live data and off for reference data.
- Prefetch the next page of a paginated table, and the detail of a row on hover where it helps.

**Server**

- `lib/cache.ts` is a small in-process TTL cache for **reference data only**: rate cards, services, service requirements, message templates, districts. Entries expire after 10 minutes and are cleared at once when the owning service writes, and on a NOTIFY from another process.
- **Never cache** schedules, bookings, balances, payments, stock or anything with money in it. Those come from the database on every request, and the views keep them cheap.
- Reference endpoints send an `ETag` (Express does this by default) so unchanged data returns `304`.
- API responses with personal or money data send `Cache-Control: no-store`.

**Database**

- Prefer plain views over materialized views, so numbers are always current. Before caching a slow query, add the right index and check with `EXPLAIN ANALYZE`.
- If an owner dashboard query still takes more than about 200 ms on seeded data, a materialized view refreshed by pg-boss is allowed, labelled "as of HH:MM" in the UI.

**Static files and the PWA**

- Vite gives built files hashed names, so the server can cache them for a year.
- The service worker precaches the app shell and fonts only. It never caches API responses; offline job card drafts go to Dexie, not to the HTTP cache.

## 9. Database

Database design is what Odoo weighs most. [Data model](data-model.md) is the full reference.

- **SQL is the source of truth.** Every change is a new numbered file in `db/migrations/` (`0002_add_client_ref_to_job_card.sql`). Never edit a migration that is already on `develop`; add a new one.
- After changing the schema, run `npm run db:reset` (migrate, seed, run checks) and `npm run db:types` (kysely-codegen), and commit the regenerated types with the migration.
- One person changes the schema at a time. Say so on the team chat before you start.
- **The database protects itself.** Zod gives friendly messages; `CHECK`, foreign keys, exclusion constraints, unique and partial indexes, and enums are the final guard. A new business rule that must never break gets a constraint and a test in `db/checks/check_constraints.sql`.
- **Derived numbers are views**, not stored columns: balances, billable hours, deposit settlement, stock, profit. Generated columns are fine for row-level arithmetic.
- **Aggregate in SQL.** Never load rows into JavaScript to sum them. Never run a query inside a loop; use a join or `IN`.
- Select only the columns the screen needs.
- **Indexes** on every foreign key and every filter or sort column, in the order queries use them.
- **Delete rules are deliberate.** Financial and operational history is never deleted: void or cancel with a reason. Reference records that were used are deactivated.
- Seed data is realistic, covers every role and status, and is the only place sample data lives. No hard-coded arrays in the app.

## 10. Validation

Every input is validated **twice**: in the form for instant feedback, and in the API as the source of truth. Both use the **same Zod schema** from `packages/shared`, so the messages match.

| Rule                         | Detail                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| Server first                 | Every route with a body, query or params runs `validate(schema)`                          |
| Per-field errors             | Each error shows under its field with a red border; form-level errors show above the form |
| Server errors reach the form | The `fields` of a `400` response go straight into react-hook-form's errors                |
| Clear messages               | "Enter a 10-digit mobile number starting with 6 to 9", not "Invalid input"                |
| Clean the input              | Trim strings, coerce numbers, reject unknown enum values                                  |
| Limits everywhere            | String lengths, number ranges, page size, JSON body `100kb`, upload size and type         |
| No double submits            | The submit button is disabled while a request is in flight                                |
| `noValidate` on forms        | Our messages replace the browser's own                                                    |

Cover for each field: required · length · format (phone `^[6-9]\d{9}$`) · range (area > 0, meter readings in order) · allowed values · uniqueness (`409` with a field message) · cross-field rules (end after start, downtime at most the meter difference).

## 11. User interface

Clean, calm and fast to use by office staff on a laptop and by operators on a phone in the field.

**Look**

- **One theme.** Colours, radii and fonts are tokens in `index.css` under `@theme`. Components use theme classes, never raw hex values.
- shadcn/ui primitives and our `components/common` pieces only. Don't restyle a button on one page.
- **Spacing** follows Tailwind's scale (`gap-4`, `p-6`); no arbitrary pixel values. Content is capped at `max-w-7xl` and the board may use the full width.
- **Typography:** one font family (Noto Sans, with Devanagari), three text sizes per screen at most, two weights. Numbers use `tabular-nums` and are right-aligned in tables.
- **Colour has meaning.** Green for done and paid, amber for waiting and due, red for clashes, overdue and breakdowns, grey for cancelled. Status always shows a word too, never colour alone.
- Whitespace over borders. Cards for groups, not boxes around every field.

**Behaviour**

- **One primary action per screen**, top right in `PageHeader`. Secondary actions are outline or ghost buttons.
- Every data screen has **loading** (skeleton, not a spinner over a blank page), **error** (`ErrorState` with a retry) and **empty** (`EmptyState` that says what to do next) states.
- Every action gives feedback: buttons disable while saving, a toast on success, and the view updates in place.
- **Confirm** before anything destructive or irreversible (cancel a booking, void a bill).
- Every page is reachable from the menu, the current page is highlighted, and detail pages have a way back. No dead buttons.
- Menus show only what the role can use.

**Responsive and field use**

- Check every screen at **375 px** and **1280 px** before pushing. Wide tables scroll inside their card; the page never scrolls sideways.
- Operator screens use large touch targets (at least **44 px**), short forms, the camera for photos, and stay usable in sunlight (high contrast).

**Language and accessibility**

- All visible text goes through `t()`; no hard-coded strings in components. Hindi and English keys are added together.
- Money as `₹1,20,000` (Indian grouping), dates as `20 Jun 2026`, times as `06:00`.
- Every input has a `<label>`, buttons are `<button>`, focus is visible, and forms submit on Enter.
- Sentence case for labels and headings, using the brief's own words (booking, job card, khata).

## 12. Security

- **No secrets in git.** Only `.env.example` with placeholders is committed.
- Passwords and PINs are hashed with bcrypt and never logged or returned.
- The JWT lives in an `httpOnly`, `SameSite=Lax` cookie. `requireAuth` loads the user on every request, so a role change or deactivation applies at once. Roles are never read from the request body.
- Every route except login and health requires auth. Role checks happen on the server. An operator only reaches their own jobs; anything else is `404`.
- Kysely parameterises every value. Never build SQL from strings; sort columns come from a whitelist.
- Uploads: images only, at most 5 MB, stored under random names, served without directory listing.
- CORS allows only the web origin. JSON body limit `100kb`. Login is rate limited.
- The audit log records who did what to bookings, money and stock.

## 13. AI-assisted code

The organizers ask us to understand AI-generated code before using it.

- **The person who commits AI-generated code owns it.** You have read every line, adapted it to our structure, and can explain it to the evaluator.
- AI output follows this document: our helpers, our components, our error format, our theme. Rewrite anything that brings in a new pattern or duplicates a shared piece.
- Generate small pieces, read them, run them. Don't paste a whole file you haven't read.
- Note `AI-assisted: yes` in the pull request when an assistant wrote a meaningful part, and add a `Co-authored-by:` trailer.
- AI assistants read [AGENTS.md](../AGENTS.md) or [CLAUDE.md](../CLAUDE.md), which point them here.

## 14. Testing and debugging

**Before every push**

1. `npm run check` passes (lint, typecheck, tests).
2. The happy path works in the browser.
3. Bad input is refused with the right message, in the form and directly against the API.
4. A user without permission gets `403` or `404`.
5. The screen looks right at 375 px and 1280 px; the console shows no errors.

**Automated tests** (Vitest) cover the money and booking services first: rate lookup by date and group, billable hours, deposit settlement, bill totals, and the `23P01` → `409` mapping. `db/checks/check_constraints.sql` proves the database rules and runs in `npm run db:reset`.

**CI** repeats the automated part on every pull request. A new rule gets its own script in `scripts/ci/` and one step in `ci.yml`, so the workflow never holds logic.

**Debugging.** Reproduce first, then read the evidence: the network tab, the API's request log line, the error handler's stack trace, and the table itself in `psql`. Use `EXPLAIN ANALYZE` for slow queries. Fix the cause, and say what it was in the `fix` commit body.

**Integration checkpoints** are in the [implementation plan](implementation-plan.md#5-hour-by-hour): everyone pulls `develop` and the lead runs the full journey end to end.

## 15. Scope: no overkill

- Build what the brief asks for and build it well. A smaller app that works and validates properly beats a large, half-broken one.
- **Not used:** backend-as-a-service, hosted databases, third-party APIs in the core flow (SMS, WhatsApp, telephony, payments, maps, cloud storage), Redis, WebSockets, microservices, Docker, GraphQL, Redux, ORMs that own the schema, PDF libraries.
- **Feature priority:** (1) the core flow end to end, (2) validation and error states, (3) dashboard, search and filters, (4) polish, (5) stretch items.
- **Feature freeze** at the time in the implementation plan. After it, only fixes, docs and the demo.

## 16. Definition of done

- [ ] It meets its `PS-n` requirement and [§14](#14-testing-and-debugging) passes
- [ ] It reuses shared schemas, helpers and components, and adds no duplicate of an existing one
- [ ] Lists are paginated, searchable or filterable where the brief needs it, and backed by indexes
- [ ] Query keys come from the module's factory, and mutations and SSE events invalidate the right keys
- [ ] Validated in the form and the API with the same schema, with per-field messages
- [ ] Loading, error and empty states; theme tokens and shared components; works at 375 px and 1280 px
- [ ] All text goes through `t()` with Hindi and English keys
- [ ] Data comes from the API and database; no hard-coded arrays
- [ ] Each function, file and component has one job, and shared code is extended with data rather than edited per feature ([SOLID, §4](#4-coding-standard))
- [ ] Rules are in the service; any schema change has a migration, regenerated types, a check if it's a hard rule, and an updated [data-model.md](data-model.md)
- [ ] [api.md](api.md), the README and `.env.example` are updated as needed, and the `PS-n` status in [requirements.md](requirements.md) is current
- [ ] Committed per [CONTRIBUTING.md](../CONTRIBUTING.md) and merged into `develop` through a reviewed pull request
- [ ] A journal entry is added in the same pull request

## 17. Work journal

Every team member and coding agent records work that changes the repository or database in [`docs/journal/`](journal/README.md), in the same branch and pull request as the change. State the database impact explicitly, including "no schema change".
