# Data model

| Field             | Value                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version           | 0.4                                                                                                                                                                                                                             |
| Owner             | Database owner (Jasil M)                                                                                                                                                                                                        |
| Last updated      | 19 December 2026                                                                                                                                                                                                                |
| Related documents | [Data dictionary](data-dictionary.md) · [Naming conventions](naming-conventions.md) · [Engineering standards §9](engineering-standards.md#9-database) · [Implementation plan §3](implementation-plan.md#3-database-at-a-glance) |

The source of truth is [`0001_initial_schema.sql`](../db/migrations/0001_initial_schema.sql) followed by [`0002_roles_staff_partner.sql`](../db/migrations/0002_roles_staff_partner.sql) and [`0003_machine_service_budget.sql`](../db/migrations/0003_machine_service_budget.sql) and [`0004_meter_progress.sql`](../db/migrations/0004_meter_progress.sql): 34 tables and 11 views. Reference data is in [`db/seeds/`](../db/seeds), followed by demo data for the demo script ([`0004_demo_data.sql`](../db/seeds/0004_demo_data.sql): 40 villages, 1,200 farmers, last season's work and money, and today's queue); [`check_constraints.sql`](../db/checks/check_constraints.sql) contains 42 check cases.

This document explains the design: the entity relationship diagram, the keys and the rules. For every column, type, default, constraint and index, see the generated [data dictionary](data-dictionary.md).

## How the data flows

A request becomes a booking, the booking is scheduled, the job card records the work, and the bill follows the job card. Every arrow below is a foreign key in the diagram that follows.

```mermaid
flowchart LR
    farmer["farmer and field"] --> request["booking_request<br/>call, missed call, voice note"]
    request --> booking["booking<br/>fair queue, quoted rate"]
    booking --> mschedule["machine_schedule<br/>no double booking, service budget"]
    booking --> oschedule["operator_schedule<br/>no double booking, leave"]
    booking --> jobcard["job_card<br/>meter readings, photo, confirmation"]
    jobcard --> invoice["invoice_line and invoice"]
    toolco["tool_checkout<br/>deposit, late fee"] --> invoice
    invoice --> payment["payment<br/>cash, UPI, bank"]
    jobcard -. "advances engine hours" .-> machine["machine"]
    machine -. "service due" .-> maint["maintenance_event"]
```

## Entity relationship diagram

This diagram describes migrations `0001` to `0003`. Migration `0003` adds no tables or foreign keys; see [Migration 0003](#migration-0003-service-hours-and-travel). The role change in [issue #25](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/25) is included. The remaining changes in [issue #4](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/4) require later migrations.

All 34 tables and all 62 foreign-key constraints are shown. Table boxes contain primary keys, foreign keys, and selected identifying attributes. Read the migrations for the remaining columns, exact numeric precision, defaults, indexes, and checks. GitHub renders the Mermaid block below; use its diagram controls to enlarge it.

### Reading the diagram

| Notation                 | Meaning                                                   |
| ------------------------ | --------------------------------------------------------- |
| `PK`, `FK`, `UK`         | Primary key, foreign-key column, single-column unique key |
| `\|\|` at the parent end | Each child references exactly one parent                  |
| `\|o` at the parent end  | Each child references zero or one parent                  |
| `o{` at the child end    | A parent can have zero or more children                   |
| `o\|` at the child end   | A parent can have zero or one child                       |
| Solid line               | The parent's key forms part of the child's primary key    |
| Dashed line              | The child has an independent primary key                  |

Relationship labels name the child-side foreign-key columns. A comma-separated label is one composite constraint. Optionality follows column nullability; checks may require an optional reference in a particular workflow state. The [Mermaid ER reference](https://mermaid.js.org/syntax/entityRelationshipDiagram.html) explains the notation.

```mermaid
erDiagram
    %% People and places
    app_user {
        bigint id PK
        text full_name
        text phone UK
        user_role role
    }
    district {
        smallint id PK
        text name UK
    }
    village {
        integer id PK
        smallint district_id FK
        text name
    }
    farmer_group {
        integer id PK
        integer village_id FK
        bigint leader_farmer_id FK
    }
    farmer {
        bigint id PK
        integer village_id FK
        integer farmer_group_id FK
        text phone UK
    }
    field {
        bigint id PK
        bigint farmer_id FK
        integer village_id FK
        text label
    }

    %% Services, assets, rates, and seasons
    machine_type {
        smallint id PK
        text code UK
    }
    rental_service {
        smallint id PK
        text code UK
        billing_unit billing_unit
        numeric engine_hours_per_acre
    }
    service_requirement {
        smallint rental_service_id PK, FK
        smallint machine_type_id PK, FK
    }
    rate_card {
        integer id PK
        smallint rental_service_id FK
        integer farmer_group_id FK
    }
    machine {
        integer id PK
        smallint machine_type_id FK
        text code UK
    }
    tool {
        integer id PK
        smallint rental_service_id FK
        text code UK
    }
    season {
        smallint id PK
        text name UK
    }

    %% Requests, bookings, and calendars
    booking_request {
        bigint id PK
        bigint farmer_id FK
        integer farmer_group_id FK
        smallint rental_service_id FK
        bigint parent_booking_id FK
        bigint handled_by FK
    }
    booking {
        bigint id PK
        bigint booking_request_id FK
        bigint farmer_id FK
        bigint field_id FK
        smallint rental_service_id FK
        smallint season_id FK
        bigint queue_override_by FK
        bigint created_by FK
    }
    machine_schedule {
        bigint id PK
        integer machine_id FK
        bigint booking_id FK
        machine_block_kind kind
        timestamptz starts_at
        timestamptz ends_at
        smallint travel_minutes
        boolean is_cancelled
    }
    operator_schedule {
        bigint id PK
        bigint operator_id FK
        user_role operator_role FK
        bigint booking_id FK
    }

    %% Field jobs, tools, and workshop
    job_card {
        bigint id PK
        bigint booking_id FK, UK
        integer machine_id FK
        bigint operator_id FK
        user_role operator_role FK
    }
    fuel_log {
        bigint id PK
        integer machine_id FK
        bigint job_card_id FK
        bigint filled_by FK
    }
    field_cash {
        bigint id PK
        bigint job_card_id FK
        bigint collected_by FK
        bigint handed_over_to FK
    }
    tool_checkout {
        bigint id PK
        integer tool_id FK
        bigint farmer_id FK
        bigint booking_id FK
        bigint checked_out_by FK
        bigint checked_in_by FK
    }
    maintenance_event {
        bigint id PK
        integer machine_id FK
        bigint reported_by FK
        text mechanic_contact
    }
    spare_part {
        integer id PK
        smallint machine_type_id FK
        text part_no UK
    }
    spare_part_movement {
        bigint id PK
        integer spare_part_id FK
        bigint maintenance_event_id FK
        bigint moved_by FK
    }

    %% Bills, khata, and costs
    invoice {
        bigint id PK
        bigint farmer_id FK
        bigint created_by FK
        text invoice_no UK
    }
    invoice_line {
        bigint id PK
        bigint invoice_id FK
        bigint job_card_id FK
        bigint tool_checkout_id FK
    }
    payment {
        bigint id PK
        bigint farmer_id FK
        bigint received_by FK
    }
    operator_payout {
        bigint id PK
        bigint operator_id FK
        user_role operator_role FK
    }
    machine_loan {
        integer id PK
        integer machine_id FK
    }
    expense {
        bigint id PK
        integer machine_id FK
        integer machine_loan_id FK
        bigint recorded_by FK
    }
    subsidy_claim {
        integer id PK
        integer machine_id FK
    }

    %% Messages and audit
    message_template {
        text code PK
        language_code language PK
    }
    notification_outbox {
        bigint id PK
        text template_code FK
        language_code language FK
    }
    audit_log {
        bigint id PK
        bigint actor_id FK
    }
    report_share {
        uuid token PK
        bigint created_by FK
    }

    %% People and places
    district ||..o{ village : "district_id"
    village ||..o{ farmer_group : "village_id"
    farmer |o..o{ farmer_group : "leader_farmer_id"
    village ||..o{ farmer : "village_id"
    farmer_group |o..o{ farmer : "farmer_group_id"
    farmer ||..o{ field : "farmer_id"
    village ||..o{ field : "village_id"

    %% Services and assets
    rental_service ||--o{ service_requirement : "rental_service_id"
    machine_type ||--o{ service_requirement : "machine_type_id"
    rental_service ||..o{ rate_card : "rental_service_id"
    farmer_group |o..o{ rate_card : "farmer_group_id"
    machine_type ||..o{ machine : "machine_type_id"
    rental_service ||..o{ tool : "rental_service_id"

    %% Requests, bookings, and calendars
    farmer |o..o{ booking_request : "farmer_id"
    farmer_group |o..o{ booking_request : "farmer_group_id"
    rental_service |o..o{ booking_request : "rental_service_id"
    booking |o..o{ booking_request : "parent_booking_id"
    app_user |o..o{ booking_request : "handled_by"
    booking_request |o..o{ booking : "booking_request_id"
    farmer ||..o{ booking : "farmer_id"
    field |o..o{ booking : "field_id, farmer_id"
    rental_service ||..o{ booking : "rental_service_id"
    season ||..o{ booking : "season_id"
    app_user |o..o{ booking : "queue_override_by"
    app_user ||..o{ booking : "created_by"
    machine ||..o{ machine_schedule : "machine_id"
    booking |o..o{ machine_schedule : "booking_id"
    app_user ||..o{ operator_schedule : "operator_id, operator_role"
    booking |o..o{ operator_schedule : "booking_id"

    %% Field jobs, tools, and workshop
    booking ||..o| job_card : "booking_id"
    machine ||..o{ job_card : "machine_id"
    app_user ||..o{ job_card : "operator_id, operator_role"
    machine ||..o{ fuel_log : "machine_id"
    job_card |o..o{ fuel_log : "job_card_id"
    app_user ||..o{ fuel_log : "filled_by"
    job_card ||..o{ field_cash : "job_card_id"
    app_user ||..o{ field_cash : "collected_by"
    app_user |o..o{ field_cash : "handed_over_to"
    tool ||..o{ tool_checkout : "tool_id"
    farmer ||..o{ tool_checkout : "farmer_id"
    booking |o..o{ tool_checkout : "booking_id"
    app_user ||..o{ tool_checkout : "checked_out_by"
    app_user |o..o{ tool_checkout : "checked_in_by"
    machine ||..o{ maintenance_event : "machine_id"
    app_user ||..o{ maintenance_event : "reported_by"
    machine_type ||..o{ spare_part : "machine_type_id"
    spare_part ||..o{ spare_part_movement : "spare_part_id"
    maintenance_event |o..o{ spare_part_movement : "maintenance_event_id"
    app_user ||..o{ spare_part_movement : "moved_by"

    %% Bills, khata, and costs
    farmer ||..o{ invoice : "farmer_id"
    app_user ||..o{ invoice : "created_by"
    invoice ||..o{ invoice_line : "invoice_id"
    job_card |o..o{ invoice_line : "job_card_id"
    tool_checkout |o..o{ invoice_line : "tool_checkout_id"
    farmer ||..o{ payment : "farmer_id"
    app_user ||..o{ payment : "received_by"
    app_user ||..o{ operator_payout : "operator_id, operator_role"
    machine ||..o{ machine_loan : "machine_id"
    machine |o..o{ expense : "machine_id"
    machine_loan |o..o{ expense : "machine_loan_id"
    app_user ||..o{ expense : "recorded_by"
    machine ||..o{ subsidy_claim : "machine_id"

    %% Messages and audit
    message_template ||..o{ notification_outbox : "template_code, language"
    app_user |o..o{ audit_log : "actor_id"
    app_user ||..o{ report_share : "created_by"
```

### Composite keys and relationship limits

- `user_role` contains `owner`, `staff`, `operator`, and `partner`. Migration `0002` renames existing office accounts to staff. Former mechanic accounts become inactive staff records so their IDs and audit references remain intact; they cannot log in. The `partner` enum value has no new permissions assigned.
- `maintenance_event.mechanic_contact` is optional text. Existing mechanic names and phone numbers are copied there before `mechanic_id` is removed; it is not an account reference. Breakdown alerts go to staff or the owner (PS-21).

- `service_requirement` has primary key `(rental_service_id, machine_type_id)`. It resolves the many-to-many relationship between services and required machine types; `quantity` records how many are needed.
- `message_template` has primary key `(code, language)`. An outbox row references both columns together, so a template in one language cannot satisfy a reference to another.
- `booking.(field_id, farmer_id)` references the unique pair `field.(id, farmer_id)`. A non-null field must belong to the booking's farmer.
- `operator_schedule`, `job_card`, and `operator_payout` reference `app_user.(id, role)` through `(operator_id, operator_role)`. Their role checks require `operator_role = 'operator'`.
- `job_card.booking_id` is unique: a booking can have zero or one job card. Other booking references, including `booking_request_id` and `tool_checkout.booking_id`, are not unique.
- `tool_checkout.tool_id` is unique only while `returned_at IS NULL`. A tool has many historical checkouts, with at most one open checkout.
- `invoice_line` permits at most one of `job_card_id` and `tool_checkout_id`; both may be null. Neither source reference is unique.
- `farmer_group.leader_farmer_id` and `farmer.farmer_group_id` are separate references. The schema does not require the leader to be a member of that group.
- `audit_log.entity` and `entity_id` describe the audited record without a foreign key. `report_share.report` selects a report name; it does not reference a stored report table.

### Scheduling and rate constraints

| Constraint                   | What the schema enforces                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| `machine_no_double_booking`  | Active machine calendar intervals cannot overlap; jobs, services, and breakdowns share the calendar    |
| `operator_no_double_booking` | Active operator calendar intervals cannot overlap; leave blocks job slots                              |
| `rate_card_no_overlap`       | Rate validity ranges cannot overlap for a service and group; a null group represents the standard rate |
| `season_no_overlap`          | Season date ranges cannot overlap                                                                      |
| `payout_no_overlap`          | Payout date ranges cannot overlap for one operator                                                     |

Calendar intervals use `[start, end)`, so consecutive slots can share an endpoint. Rate, season, and payout date ranges include both endpoint dates. `is_cancelled` removes a calendar row from its exclusion constraint. Cancelling a booking sets it on that booking's machine and operator rows automatically (trigger `cancelled_booking_releases_calendar`, migration `0002`), so the slots are free again.

## Derived views

Views calculate values from the tables above and do not introduce foreign-key relationships. Their columns are listed in the [data dictionary](data-dictionary.md#views).

| View                       | Source tables                                                                                                                             | Purpose                                                                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `booking_queue`            | `booking`, `farmer`                                                                                                                       | Queue position by service, priority, request time, and booking ID                                                                                        |
| `job_card_billable`        | `job_card`, `booking`, `rental_service`                                                                                                   | Confirmed work quantity with downtime deducted from hourly jobs                                                                                          |
| `farmer_balance`           | `farmer`, `invoice`, `invoice_line`, `payment`                                                                                            | Non-void billed total minus payments                                                                                                                     |
| `dues_by_village`          | `village`, through `farmer_balance`                                                                                                       | Farmers owing money and positive balances by village                                                                                                     |
| `tool_checkout_settlement` | `tool_checkout`                                                                                                                           | Late days, fees, damage, deposit refund, and shortfall                                                                                                   |
| `machine_service_due`      | `machine`, `machine_type`                                                                                                                 | Service due and overdue engine hours                                                                                                                     |
| `machine_service_budget`   | `machine`, `machine_type`, `machine_schedule`, `job_card`                                                                                 | Engine hours left before service, counting hours already booked (migration `0002`)                                                                       |
| `spare_part_stock`         | `spare_part`, `spare_part_movement`                                                                                                       | Stock on hand and reorder flag                                                                                                                           |
| `machine_diesel_check`     | `machine`, `fuel_log`                                                                                                                     | Weekly fuel totals and meter-based consumption ratio                                                                                                     |
| `machine_profit`           | `machine`, `invoice`, `invoice_line`, `job_card`, `fuel_log`, `maintenance_event`, `spare_part_movement`, `expense`                       | All-time billed income, running costs, profit, and meter hours per machine                                                                               |
| `operator_hours`           | `job_card`                                                                                                                                | Daily meter and clock hours per operator                                                                                                                 |
| `operator_job`             | `operator_schedule`, `booking`, `farmer`, `field`, `village`, `rental_service`, `machine_schedule`, `machine`, `machine_type`, `job_card` | One row per job on an operator's calendar (paired with the engine machine of the slot) with farmer, field, machine and job card state (migration `0005`) |

## Migration 0003: service hours and travel

[`0003_machine_service_budget.sql`](../db/migrations/0003_machine_service_budget.sql) adds four rules about the machine calendar.

| Object                                 | Kind                                    | Rule it enforces                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `machine_within_service_hours`         | `BEFORE` trigger on `machine_schedule`  | A job may not take an engine past its service: hours run since the last service + hours already booked + this job's work hours ≤ `service_interval_hours`. It locks the machine row first, so simultaneous bookings are checked one after the other. Raises `23514` with constraint name `machine_within_service_hours`.                                                             |
| `travel_fits_in_block`                 | Check on `machine_schedule`             | `starts_at` is departure, so the drive sits inside the block and the exclusion constraint covers it; travel must be shorter than the block                                                                                                                                                                                                                                           |
| `meter_within_elapsed_time`            | Check on `job_card`                     | An end reading needs an end time, and the meter hours it adds cannot exceed the elapsed time by more than 0.5 h. A mistyped reading such as 12450 for 1245 is refused, so it cannot push a machine's meter far past its service.                                                                                                                                                     |
| `job_card_advances_engine_hours`       | `BEFORE` trigger on `job_card`          | Moves `machine.engine_hours` only by changes to the hours this card has counted (`job_card.counted_engine_hours`): a new card adds its hours, a correction adds the difference, a change of machine moves the hours across (not once the farmer has confirmed). A wrong start reading cannot give free hours, and late or out-of-order cards give the same total (migration `0004`). |
| `job_card_history_kept`                | `BEFORE DELETE` trigger on `job_card`   | A card that has added engine hours cannot be deleted; operational history is corrected, not removed (`job_card_history_kept`, `23514`). A card the farmer has confirmed also cannot have its hours lowered or moved to another machine (`job_card_confirmed_hours_kept`), and a card that has added hours cannot move to another booking (`job_card_booking_kept`).                  |
| `scheduled_service_is_genuine`         | `BEFORE` trigger on `maintenance_event` | A resolved `scheduled_service` needs a reading between the last service and the meter, and a service block on the machine calendar (`service_reading_matches_meter`, `service_needs_calendar_block`, both `23514`)                                                                                                                                                                   |
| `scheduled_service_resets_budget`      | `AFTER` trigger on `maintenance_event`  | A genuine resolved `scheduled_service` sets `last_service_engine_hours` to the reading at service                                                                                                                                                                                                                                                                                    |
| `cancelled_booking_releases_calendar`  | `AFTER` trigger on `booking`            | Cancelling a booking cancels its machine and operator blocks, so the slots are free again                                                                                                                                                                                                                                                                                            |
| `machine_service_budget`               | View                                    | Per engine: interval, hours since service, planned hours, hours left. The booking board shows it.                                                                                                                                                                                                                                                                                    |
| `machine_planned_engine_hours()`       | Function                                | Work hours of live job blocks whose booking is open and whose job card has no end reading                                                                                                                                                                                                                                                                                            |
| `schedule_work_hours()`                | Function                                | A block's length minus its travel, in hours                                                                                                                                                                                                                                                                                                                                          |
| `rental_service.engine_hours_per_acre` | Column                                  | Sizes per-acre jobs on the calendar; only for acre-billed services                                                                                                                                                                                                                                                                                                                   |

**Booked hours are planned, not actual.** A booking's blocks on a machine count their work time, unrounded, added up, minus the hours already counted from that booking's job card on that machine (taken off once for the booking, never below zero); the meter counts those hours instead (migration `0004`). Travel to the field is in the block but is not engine work.

**Rule for the booking service:** write the operator's job block with the same `starts_at` (departure) and `ends_at` as the machine block.

## Migration 0005: the operator in the field

[`0005_field_jobs.sql`](../db/migrations/0005_field_jobs.sql) adds what the operator's phone screen needs.

| Object                      | Kind                  | Rule it enforces                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `operator_job`              | View                  | An operator's jobs with the farmer, field, machine and job card state. The job-cards module reads this view instead of the booking, schedule and farmer tables. A service can book an attachment as well as a tractor, so the view pairs each operator slot with the machine that has an engine (the one with the hour meter); attachments are left out, and blocks are paired by overlapping time. |
| `field_cash`                | Table                 | Cash an operator took from a farmer on site, recorded against the job card. It stays with the operator until an office user marks it handed over.                                                                                                                                                                                                                                                   |
| `handover_is_complete`      | Check on `field_cash` | `handed_over_at` and `handed_over_to` are both set or both empty, so a handover always names who received the cash.                                                                                                                                                                                                                                                                                 |
| `handover_after_collection` | Check on `field_cash` | Cash cannot be handed over before it was collected.                                                                                                                                                                                                                                                                                                                                                 |
| `field_cash_open_idx`       | Partial index         | The office list of cash still with operators, oldest first.                                                                                                                                                                                                                                                                                                                                         |

`field_cash` is not a payment: it does not change a farmer's khata. The payments module records a payment when it receives a handed-over amount.

## Keeping this model current

Update the diagram, relationship notes, and view list in the same change as each new migration. Preserve the migration's actual cardinalities, including nullable and composite references. Then regenerate the [data dictionary](data-dictionary.md) with `npm run docs:dictionary` against a freshly migrated database, which covers every column and index. Follow [Documentation rules §6](documentation-rules.md#6-data-model-documentation).
