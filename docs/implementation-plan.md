# Dharti Agri Rentals: team plan for the final

**Pitch:** from a missed call to the mandi payment, one system where a machine can never be promised to two farmers, and every rupee on a bill traces back to a meter reading the farmer confirmed.

**Decision:** Agri Equipment Rental. The database is ready and tested: [`db/migrations/0001_initial_schema.sql`](../db/migrations/0001_initial_schema.sql) (34 tables, 10 views), [`db/seeds/0001_reference_data.sql`](../db/seeds/0001_reference_data.sql) (fleet, rates, seasons, Hindi messages) and [`db/checks/check_constraints.sql`](../db/checks/check_constraints.sql) (17 rules the database enforces, all passing on PostgreSQL 15).

The plan uses hours from the start (H+0:00). If you build from 9:00 to 17:00 like last round, H+0:00 is 9:00.

## 1. What we build

### Must have (the demo depends on these)

| #   | Screen                                                                                           | Who uses it | Brief scene                        |
| --- | ------------------------------------------------------------------------------------------------ | ----------- | ---------------------------------- |
| 1   | Request inbox: calls, missed calls, voice notes, oldest first                                    | Staff       | Calls before the monsoon           |
| 2   | Farmer profile: fields (bigha converted to acres), bookings, khata, tools out                    | Staff       | Calls before the monsoon           |
| 3   | Booking board: machines and operators by hour, fair queue beside it                              | Staff       | After the 100 mm rain              |
| 4   | Operator phone screen (375 px): today's jobs, meter readings, stuck time, photo, farmer confirms | Operator    | Stuck in the black soil            |
| 5   | Tools desk: check out, check in with condition, deposit settlement slip, overdue list            | Staff       | Whitefly in August                 |
| 6   | Workshop: service due by engine hours, report breakdown, spare part stock                        | Staff       | The wheat harvest                  |
| 7   | Billing and khata: bill from confirmed job cards, cash and UPI payments, reminders               | Staff       | The owner, after the wheat is sold |
| 8   | Owner dashboard: today, week, season; profit and use per machine; dues by village                | Owner       | The owner, after the wheat is sold |
| 9   | Outbox: every SMS and WhatsApp message, rendered in Hindi                                        | Everyone    | All                                |

### Stretch (only after checkpoint 3 is green)

Diesel check per machine, operator payouts, loan EMIs and expenses, subsidy claim tracker, read-only share link, public queue display page.

### User roles

Staff handle the office and workshop screens; owners and operators keep their existing responsibilities. Mechanics have no login. Partners sign up from the sign-in page, list the machines they own for the owner or staff to approve, and see their wallet (issue #73, migration `0010`); they see nothing of anyone else's.

### Not doing

Real SMS or WhatsApp sending (the outbox stands in, as Odoo asks for minimal third-party APIs), maps, voice-note transcription, offline mode.

## 2. Stack

**Confirmed on 19 December 2026.** PostgreSQL is the core: it enforces the rules, calculates the money in views and announces changes. The full table with the reason for each choice, and the rules for reuse, pagination, caching and UI, are in [Engineering standards §1](engineering-standards.md#1-stack).

| Layer              | Choice                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database           | PostgreSQL 15, local; numbered SQL migrations; Kysely + kysely-codegen                                                                                             |
| API                | Node 22, Express 5, strict TypeScript, Zod in `packages/shared`, pg-boss, `LISTEN/NOTIFY` → SSE, bcrypt + JWT cookie, multer to `uploads/`                         |
| Web                | React 19, Vite, React Router, TanStack Query, Tailwind 4, shadcn/ui, react-hook-form, Recharts, react-i18next, Noto Sans Devanagari, PWA (Dexie drafts as stretch) |
| Messages and bills | `notification_outbox` and an outbox screen; HTML print pages                                                                                                       |
| Quality            | Vitest, `db/checks/check_constraints.sql`, ESLint, Prettier, git hooks                                                                                             |

**Not used:** Neon, Supabase or any hosted database; Prisma or Drizzle; MSG91, WhatsApp, Exotel, Cloudinary, Razorpay; pdfkit; Redis, WebSockets, React Native; hosting.

**Database errors become friendly messages in one error handler:**

| Postgres code | Meaning                                       | HTTP | Message to show                               |
| ------------- | --------------------------------------------- | ---- | --------------------------------------------- |
| 23P01         | Exclusion: machine or operator already booked | 409  | "TR-01 is already booked from 06:00 to 09:00" |
| 23505         | Unique: tool already out, phone already used  | 409  | Per field                                     |
| 23503         | Foreign key: wrong field or role              | 400  | Per field                                     |
| 23514         | Check: missing reason, bad phone              | 400  | Per field                                     |

## 3. Database at a glance

| Area                  | Tables                                                                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| People and places     | app_user, district, village, farmer_group, farmer, field                                                                                                                                 |
| What we hire out      | machine_type, rental_service, service_requirement, rate_card, machine, tool, season                                                                                                      |
| Requests and bookings | booking_request, booking, machine_schedule, operator_schedule                                                                                                                            |
| Work done             | job_card, fuel_log, tool_checkout                                                                                                                                                        |
| Workshop              | maintenance_event, spare_part, spare_part_movement                                                                                                                                       |
| Money                 | invoice, invoice_line, payment, operator_payout, machine_loan, expense, subsidy_claim                                                                                                    |
| Messages and trust    | message_template, notification_outbox, audit_log, report_share                                                                                                                           |
| Views                 | booking_queue, job_card_billable, farmer_balance, dues_by_village, tool_checkout_settlement, machine_service_due, spare_part_stock, machine_diesel_check, machine_profit, operator_hours |

### Rules the database itself refuses to break

1. One machine is never promised to two farmers at once. Jobs, services and breakdowns share one calendar, so a broken machine can't be booked either (exclusion constraint).
2. One operator is never in two places at once, and leave blocks bookings (exclusion constraint).
3. Only operators go on the operator calendar (composite foreign key on id and role).
4. A booking can only use the farmer's own field (composite foreign key).
5. Jumping the queue needs a written reason and a staff name (check constraint), and it shows on the queue.
6. Two rates for the same service and group never overlap in time (exclusion constraint).
7. A farmer can only confirm a finished job with meter readings and a photo. Stuck time must be explained and can't exceed the meter (check constraints).
8. A tool is with one farmer at a time (partial unique index).
9. Balances, stock, deposit settlements and profit are views, never stored twice.
10. A machine can't be booked past its service: hours run since the last service plus hours already booked plus the new job must fit the service interval. The check locks the machine's row, so two staff booking at once can't both squeeze in (trigger, migration 0003).
11. Travel is inside the calendar block, so a job can't start before the drive from the last one is done (exclusion constraint, migration 0003).
12. A job card's end reading moves the engine meter forward, and cannot be more than 100 hours above the start (not tied to the clock), so a typing mistake cannot lock a machine. A logged service resets the budget only with a believable reading and a service block on the calendar, and cancelling a booking frees its slots (triggers, migration 0003).

### Hidden traps in the brief, handled

- A seed drill and a straw reaper are pulled by our tractor: `service_requirement` makes each booking hold both machines and an operator.
- A bigha differs by district: acres are stored, with the district factor in `district`. What the farmer said is kept too.
- The hour stuck in mud is recorded as `downtime_minutes` with a reason, and taken off the bill.
- Late days are a separate charge. Damage comes out of the ₹1,000 deposit, and any shortfall goes to the khata.
- Rate changes don't move old bills: `booking.quoted_rate` is a snapshot.
- Machine hire carries no GST: the bill says so (`invoice.tax_note`).

## 4. Who does what

Fill in names by strength. Each person owns a vertical slice (API, screen and validation) and commits every hour.

| Role                             | Owner | Owns                                                                                                                                                       |
| -------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A, lead: database and scheduling | Jasil | Schema, migrations, seed generator, Kysely types, error mapping, availability and booking engine, queue, breakdown reassignment, dashboard queries, merges |
| B: farmers and the field         |       | Server skeleton and auth, farmers and fields, request inbox, outbox, operator phone screen, photo upload, fuel log                                         |
| C: money and tools               |       | Rate lookup, bills from job cards, payments, khata, reminders, tools desk and deposit settlement, stretch money items                                      |
| D: screens and workshop          |       | React shell and theme, shared components, booking board screen, workshop screens, straw reaper follow-up, owner dashboard screen, demo video               |

## 5. Hour by hour

| Time                      | A (lead)                                                                                                                                                                                   | B                                                                                                           | C                                                                                                 | D                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| H+0:00 to 0:20            | Everyone reads this plan and agrees what's in the MVP. Create the repo and `develop`. A applies the schema and seed and runs the check (17 PASS).                                          |                                                                                                             |                                                                                                   |                                                                                                                                    |
| H+0:20 to 1:15            | Workspace scaffold, migration runner, kysely-codegen, error middleware, Node seed generator: 40 villages, 1,200 farmers, fields, staff, last season's history                              | Express skeleton, JWT login, role guard, farmer and field API with bigha conversion                         | Rate lookup (group rate first, then standard), bill builder from `job_card_billable`, khata API   | React shell, theme tokens, shadcn/ui, role menus, login, shared DataTable, FormField, StatusBadge, ConfirmDialog, Pagination, i18n |
| **Checkpoint 1, H+1:15**  | Merge into `develop`. Login works and farmers list from the database.                                                                                                                      |                                                                                                             |                                                                                                   |                                                                                                                                    |
| H+1:15 to 3:00            | Availability API (free machines and operators per slot, travel time from village coordinates), create booking with all its schedule rows in one transaction, queue and override with audit | Request inbox, call back, find or create farmer, booking, Hindi confirmation into the outbox, outbox screen | Tools desk: check out, check in, settlement slip, overdue list and reminder                       | Booking board screen with A: grid, queue panel, conflict toast                                                                     |
| **Checkpoint 2, H+3:00**  | Scenes 1 and 2 work end to end. Merge `develop` into `main`.                                                                                                                               |                                                                                                             |                                                                                                   |                                                                                                                                    |
| H+3:00 to 5:00            | Reschedule and cancel, operator leave, breakdown moves affected jobs and notifies farmers                                                                                                  | Operator phone screen: start and end meter, stuck time, area, photo, farmer confirms; fuel fill             | Bills from confirmed job cards, cash and UPI payments, khata page, dues reminders, printable bill | Workshop: service due list, report breakdown, parts stock and reorder; straw reaper offer when a harvest job completes             |
| **Checkpoint 3, H+5:00**  | Scenes 3, 4 and 5 work. Merge into `main`.                                                                                                                                                 |                                                                                                             |                                                                                                   |                                                                                                                                    |
| H+5:00 to 6:30            | Dashboard queries for today, week and season; share link                                                                                                                                   | Diesel check; operator hours                                                                                | Expenses and EMIs, subsidy claim                                                                  | Owner dashboard screen                                                                                                             |
| **H+6:30 feature freeze** | Bug bash scene by scene, check every screen at 375 px and 1280 px, per-field error messages, README with the ERD, how to run, and the check output                                         |                                                                                                             |                                                                                                   |                                                                                                                                    |
| H+7:15 to 8:00            | Rehearse the demo twice, record the video, final merge into `main`                                                                                                                         |                                                                                                             |                                                                                                   |                                                                                                                                    |

Take breaks between checkpoints, not during them. If a slice is late at a checkpoint, cut a stretch item, never a must-have.

## 6. Demo script (about 7 minutes)

1. **Opening (20 s):** the pitch line and the ERD.
2. **Calls before the monsoon:** a missed call is waiting in the inbox. Call back Ramesh, add his field as "12 bigha", and it saves as 3.00 acres. Book it, and the Hindi confirmation appears in the outbox.
3. **After the 100 mm rain:** the queue has twenty bookings. Try to give TR-01 to a second farmer at 08:00, and the database refuses with a clear message. The sarpanch's cousin asks to jump the queue: that needs a reason, and the reason shows on the queue.
4. **Stuck in the black soil:** on a phone, the meter reads 1200.0 to 1204.5, with 60 minutes stuck and a photo. The farmer confirms, and the bill shows 3.5 hours × ₹1,000.
5. **Whitefly in August:** a sprayer comes back 3 days late with a cracked tank. The slip shows ₹900 late fee and ₹400 damage. The ₹1,000 deposit covers it, with ₹300 added to the khata.
6. **The wheat harvest:** CH-01 is flagged 80 engine hours overdue for service. Report the snapped belt: staff or the owner is alerted and the three waiting farmers get a Hindi message. Finishing a harvest sends the straw reaper offer.
7. **The owner:** the dashboard shows profit and use per machine, idle machines, and dues by village, with a share link.
8. **Close:** run `db/checks/check_constraints.sql` live, and all 17 checks pass.

## 7. Questions every one of us must be able to answer

- **Why stop double booking in the database, not in code?** Two staff can click at the same second. A check in code has a race; an exclusion constraint is atomic.
- **Why store acres?** A bigha differs by district. One unit in the database, conversion as data, and the original entry kept.
- **Why no balance column?** The balance is bills minus payments, computed in a view, so it can never drift. It's indexed on farmer, which is fine for 1,200 farmers, and it can be materialised later.
- **Why snapshot the rate on the booking?** Rates change during the season, and old bills must not move.
- **Why an outbox instead of an SMS API?** Odoo asks for minimal third-party APIs. A sender can read the outbox later, and it also records what each farmer was told.
- **Why a foreign key on (id, role)?** The database, not the code, guarantees that only operators get operator jobs.
- **Is a deposit income?** No. It's held and settled on return. Only late fees and damage become income.

## 8. Assumptions to confirm early

| Assumption                                                                  | Where it is set                                    |
| --------------------------------------------------------------------------- | -------------------------------------------------- |
| A bigha is 0.25 acre in Indore (sources disagree; set it from land records) | `district.acres_per_bigha`                         |
| Straw reaper costs ₹1,200 per acre (the brief gives no price)               | `rate_card`                                        |
| One rotavator per tractor                                                   | seed                                               |
| Tractors and harvesters are serviced every 250 engine hours                 | `machine_type.service_interval_hours`              |
| 25 sprayers and 8 pumps                                                     | seed                                               |
| A late day costs the daily rate, ₹300                                       | `tool_checkout_settlement` view                    |
| Engine hours per acre: seed drill 1.0, harvester 0.5, straw reaper 1.0      | `rental_service.engine_hours_per_acre` (seed 0003) |
