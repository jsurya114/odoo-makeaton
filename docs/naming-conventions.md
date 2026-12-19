# Naming conventions

| Field             | Value                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------- |
| Version           | 1.0                                                                                       |
| Owner             | Team lead (Jasil M)                                                                       |
| Last updated      | 19 December 2026                                                                          |
| Related documents | [Engineering standards](engineering-standards.md) · [CONTRIBUTING.md](../CONTRIBUTING.md) |

How we name variables, files, routes and database objects. Branch names and commit messages are in [CONTRIBUTING.md](../CONTRIBUTING.md).

---

## 1. General rules

- **Names say what something is or does:** `createBooking()`, not `handle()`; `settleToolCheckout()`, not `doReturn()`.
- **Booleans read as a yes/no question:** `isCancelled`, `hasPhoto`, `canOverrideQueue`.
- **Use the brief's words, the same in every layer.** The brief says "job card", so it's `job_card` in the database, `jobCards` in the API, `/api/job-cards`, `JobCardForm.tsx`, and "Job card" in the UI. Never `worklog` in one place and `job card` in another.
- **No abbreviations** except established ones: `id`, `url`, `api`, `db`, `pin`, `upi`, `sse`. Acronyms are words in camelCase: `upiReference`, `sseClient`.
- English in code, American spelling (`canceled` in new code; existing schema names stay as they are).

## 2. The same field across layers

| Layer                   | Case                                          | Example                                |
| ----------------------- | --------------------------------------------- | -------------------------------------- |
| Database table          | snake_case, **singular** (matches the schema) | `booking`, `job_card`, `tool_checkout` |
| Database column         | snake_case                                    | `farmer_id`, `starts_at`               |
| Database view           | snake_case, describes the result              | `farmer_balance`, `booking_queue`      |
| Kysely types            | generated, PascalCase                         | `Booking`, `JobCard`                   |
| API JSON and TypeScript | camelCase                                     | `farmerId`, `startsAt`                 |
| UI label                | Sentence case, through `t()`                  | "Starts at"                            |

The API converts snake_case to camelCase in one place (Kysely's `CamelCasePlugin`), never by hand.

**Suffixes carry meaning**

| Kind of value  | Rule                                                   | Examples                                                   |
| -------------- | ------------------------------------------------------ | ---------------------------------------------------------- |
| Identifiers    | `<entity>Id`; a record's own key is `id`               | `farmerId`, `machineId`                                    |
| Money          | `<what>Amount` or the brief's word (`rate`, `deposit`) | `totalAmount`, `depositAmount`, `quotedRate`               |
| Points in time | `<event>At`                                            | `startsAt`, `returnedAt`                                   |
| Calendar dates | `<what>Date` or `<what>On`                             | `validFrom`, `dueDate`                                     |
| Quantities     | the unit in the name                                   | `areaAcres`, `meterHours`, `travelMinutes`, `dieselLitres` |
| Counts         | `<what>Count`                                          | `lateDayCount`                                             |
| Collections    | plural; a lookup map is `<items>By<Key>`               | `bookings`, `machinesById`                                 |

## 3. Code

| Thing                | Convention                                                      | Example                                  |
| -------------------- | --------------------------------------------------------------- | ---------------------------------------- |
| Variables, functions | camelCase; functions start with a verb                          | `createBooking`, `formatMoney`           |
| Constants            | UPPER_SNAKE_CASE                                                | `MAX_PAGE_SIZE`, `LATE_FEE_PER_DAY`      |
| Types and interfaces | PascalCase, no `I` prefix                                       | `BookingInput`, `PageResult<T>`          |
| React components     | PascalCase                                                      | `BookingBoard`, `StatusBadge`            |
| Hooks                | `use` + PascalCase                                              | `useBookings`, `useCreateBooking`        |
| Query key factories  | `<module>Keys`                                                  | `bookingKeys.list(filters)`              |
| Event handlers       | `handle<Event>` inside, `on<Event>` as props                    | `handleSubmit`, `onSelect`               |
| Zod schemas          | `<thing>Schema`                                                 | `bookingCreateSchema`, `listQuerySchema` |
| Enum values          | match the database enum exactly                                 | `'called_back'`, `'missed_call'`         |
| Errors               | `HttpError(status, message, fields)` with an UPPER_SNAKE `code` | `MACHINE_BUSY`                           |
| SSE events           | `<entity>.<past-tense verb>`                                    | `schedule.changed`, `payment.recorded`   |
| pg-boss jobs         | `<module>.<action>`                                             | `outbox.send`, `tools.flag-overdue`      |
| i18n keys            | `<module>.<screen>.<item>`                                      | `bookings.board.title`                   |

## 4. Files and folders

| Thing                          | Convention                                                                | Example                                                            |
| ------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| React component and page files | PascalCase `.tsx`, matching the component                                 | `BookingBoard.tsx`                                                 |
| Other TypeScript files         | kebab-case `.ts`                                                          | `api-client.ts`, `query-client.ts`                                 |
| API module files               | `<module>.<role>.ts` in `modules/<module>/`                               | `bookings.routes.ts`, `bookings.service.ts`, `bookings.queries.ts` |
| Web module API file            | `<module>.api.ts` in `features/<module>/`                                 | `bookings.api.ts`                                                  |
| Folders                        | lowercase kebab-case                                                      | `job-cards/`, `components/common/`                                 |
| Migrations                     | `NNNN_<what_changed>.sql`                                                 | `0002_add_client_ref_to_job_card.sql`                              |
| Seeds                          | `NNNN_<what>.sql`                                                         | `0002_demo_data.sql`                                               |
| Docs                           | kebab-case `.md`                                                          | `engineering-standards.md`                                         |
| Journal entries                | `YYYY-MM-DD-JNNN-short-topic.md` (the uppercase `J` is the one exception) | `2026-12-19-J001-repo-standards.md`                                |
| Screenshots                    | kebab-case                                                                | `docs/screenshots/booking-board.png`                               |

## 5. Database objects

| Object                 | Convention                                           | Example                                           |
| ---------------------- | ---------------------------------------------------- | ------------------------------------------------- |
| Check constraint       | `<what>_is_<valid state>` or `<what>_within_<limit>` | `override_is_explained`, `downtime_within_meter`  |
| Exclusion constraint   | `<thing>_no_<clash>`                                 | `machine_no_double_booking`                       |
| Foreign key            | `<table>_<column>_fkey` (Postgres default)           | `booking_field_of_farmer_fkey` for composite keys |
| Unique / partial index | `<table>_<rule>`                                     | `tool_checkout_one_open_per_tool`                 |
| Plain index            | `<table>_<column or purpose>_idx`                    | `farmer_village_idx`, `booking_request_open_idx`  |
| Enum type              | snake_case noun                                      | `booking_status`                                  |

Constraint names are user-facing: the API error handler maps each name to a message, so a clear name gives a clear message.

## 6. API routes

- Prefix `/api`. **Plural kebab-case nouns** (`/api/job-cards`), `:id` for one record.
- Workflow actions are verbs under the record: `POST /api/bookings/:id/cancel`, `POST /api/tool-checkouts/:id/return`.
- Query parameters are camelCase: `?villageId=4&pageSize=20`.
- Web routes mirror the resource without `/api`: `/bookings`, `/bookings/new`, `/bookings/:id`.
