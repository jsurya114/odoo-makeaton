# Data model

| Field             | Value                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version           | 0.9                                                                                                                                                                                                                             |
| Owner             | Database owner (Jasil M)                                                                                                                                                                                                        |
| Last updated      | 20 December 2026                                                                                                                                                                                                                |
| Related documents | [Data dictionary](data-dictionary.md) · [Naming conventions](naming-conventions.md) · [Engineering standards §9](engineering-standards.md#9-database) · [Implementation plan §3](implementation-plan.md#3-database-at-a-glance) |

The source of truth is [`0001_initial_schema.sql`](../db/migrations/0001_initial_schema.sql) followed by [`0002_roles_staff_partner.sql`](../db/migrations/0002_roles_staff_partner.sql), [`0003_machine_service_budget.sql`](../db/migrations/0003_machine_service_budget.sql), [`0004_meter_progress.sql`](../db/migrations/0004_meter_progress.sql), [`0005_field_jobs.sql`](../db/migrations/0005_field_jobs.sql), [`0006_booking_edge_cases.sql`](../db/migrations/0006_booking_edge_cases.sql), [`0007_dashboard_periods.sql`](../db/migrations/0007_dashboard_periods.sql), [`0008_job_card_photos.sql`](../db/migrations/0008_job_card_photos.sql), [`0009_machine_service_interval.sql`](../db/migrations/0009_machine_service_interval.sql), [`0010_partner_equipment.sql`](../db/migrations/0010_partner_equipment.sql), [`0011_farmer_accounts.sql`](../db/migrations/0011_farmer_accounts.sql), [`0012_payment_claims.sql`](../db/migrations/0012_payment_claims.sql), [`0013_session_version.sql`](../db/migrations/0013_session_version.sql), [`0014_tool_inspection.sql`](../db/migrations/0014_tool_inspection.sql), [`0015_signup_requests.sql`](../db/migrations/0015_signup_requests.sql), [`0016_meter_follows_reading.sql`](../db/migrations/0016_meter_follows_reading.sql), [`0017_meter_span_not_clock.sql`](../db/migrations/0017_meter_span_not_clock.sql), and [`0018_login_session.sql`](../db/migrations/0018_login_session.sql): 44 tables and 14 views. Reference data is in [`db/seeds/`](../db/seeds), followed by demo data for the demo script ([`0004_demo_data.sql`](../db/seeds/0004_demo_data.sql): 40 villages, 1,200 farmers, last season's work and money, and today's queue); [`check_constraints.sql`](../db/checks/check_constraints.sql) contains 120 check cases.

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

This diagram describes migrations `0001` to `0011`. Migrations `0003`, `0004`, `0006`, `0007`, and `0009` add no tables or foreign keys; see [Migration 0003](#migration-0003-service-hours-and-travel), [Migration 0005](#migration-0005-the-operator-in-the-field), and [Migration 0006](#migration-0006-edge-cases-from-the-field). The role change in [issue #25](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/25) is included.

All 39 tables and all 74 foreign-key constraints are shown. Table boxes contain primary keys, foreign keys, and selected identifying attributes. Read the migrations for the remaining columns, exact numeric precision, defaults, indexes, and checks. GitHub renders the Mermaid block below; use its diagram controls to enlarge it.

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
    farmer_account {
        bigint user_id PK, FK
        user_role user_role FK
        bigint farmer_id FK, UK
        bigint granted_by FK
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
        uuid client_uuid UK
    }
    job_card_photo {
        bigint id PK
        bigint job_card_id FK
        text photo_path UK
        timestamptz taken_at
        bigint uploaded_by FK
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
    tool_inspection {
        bigint tool_checkout_id PK, FK
        inspection_stage stage PK
        tool_check_item item PK
        boolean is_ok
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
    payment_claim {
        bigint id PK
        bigint farmer_id FK
        text reference UK
        bigint reviewed_by FK
        bigint payment_id FK, UK
    }
    audit_log {
        bigint id PK
        bigint actor_id FK
    }
    report_share {
        uuid token PK
        bigint created_by FK
    }
    partner {
        bigint user_id PK, FK
        user_role user_role FK
        integer village_id FK
    }
    partner_equipment {
        integer id PK
        bigint partner_id FK
        smallint machine_type_id FK
        bigint reviewed_by FK
    }
    partner_payout {
        bigint id PK
        bigint partner_id FK
        bigint recorded_by FK
    }
    signup_request {
        integer id PK
        bigint reviewed_by FK
        bigint user_id FK
    }

    login_session {
        uuid id PK
        bigint user_id FK
    }

    %% People and places
    district ||..o{ village : "district_id"
    village ||..o{ farmer_group : "village_id"
    farmer |o..o{ farmer_group : "leader_farmer_id"
    village ||..o{ farmer : "village_id"
    farmer_group |o..o{ farmer : "farmer_group_id"
    farmer ||..o{ field : "farmer_id"
    app_user ||..o| farmer_account : "user_id, user_role"
    farmer ||..o| farmer_account : "farmer_id"
    app_user |o..o{ farmer_account : "granted_by"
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
    job_card ||..o{ job_card_photo : "job_card_id"
    app_user ||..o{ job_card_photo : "uploaded_by"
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
    tool_checkout ||..o{ tool_inspection : "tool_checkout_id"
    farmer ||..o{ payment : "farmer_id"
    farmer ||..o{ payment_claim : "farmer_id"
    app_user |o..o{ payment_claim : "reviewed_by"
    payment |o..o| payment_claim : "payment_id"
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

    %% Partners and their equipment
    app_user ||..o| partner : "user_id, user_role"
    village |o..o{ partner : "village_id"
    partner ||..o{ partner_equipment : "partner_id"
    machine_type ||..o{ partner_equipment : "machine_type_id"
    app_user |o..o{ partner_equipment : "reviewed_by"
    partner_equipment |o..o{ machine : "partner_equipment_id"
    partner ||..o{ partner_payout : "partner_id"
    app_user ||..o{ partner_payout : "recorded_by"
    app_user |o..o{ signup_request : "reviewed_by"
    app_user |o..o| signup_request : "user_id"
    app_user ||..o{ login_session : "user_id"
```

### Composite keys and relationship limits

- `user_role` contains `owner`, `staff`, `operator`, and `partner`. Migration `0002` renames existing office accounts to staff. Former mechanic accounts become inactive staff records so their IDs and audit references remain intact; they cannot log in. The `partner` enum value has no new permissions assigned. Migration `0011` adds `farmer`.
- `farmer_account` (migration `0011`) links a login to the farmer it belongs to. `(user_id, user_role)` references `app_user.(id, role)` with `user_role = 'farmer'`, so no other role can be linked; `user_id` is the primary key and `farmer_id` is unique, so a login sees one farmer and a farmer has one login. Most farmers have no row here: they only call.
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

| View                       | Source tables                                                                                                                             | Purpose                                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `booking_queue`            | `booking`, `farmer`                                                                                                                       | Queue position by service, priority, request time, and booking ID                                                                                                            |
| `job_card_billable`        | `job_card`, `booking`, `rental_service`                                                                                                   | Confirmed work quantity with downtime deducted from hourly jobs, and the amount to bill: quantity × quoted rate, never below the booking's minimum charge (migration `0005`) |
| `farmer_balance`           | `farmer`, `invoice`, `invoice_line`, `payment`                                                                                            | Non-void billed total minus payments                                                                                                                                         |
| `dues_by_village`          | `village`, through `farmer_balance`                                                                                                       | Farmers owing money and positive balances by village                                                                                                                         |
| `tool_checkout_settlement` | `tool_checkout`                                                                                                                           | Late days, fees, damage, deposit refund, and shortfall                                                                                                                       |
| `machine_service_due`      | `machine`, `machine_type`                                                                                                                 | Service due and overdue engine hours                                                                                                                                         |
| `machine_service_budget`   | `machine`, `machine_type`, `machine_schedule`, `job_card`                                                                                 | Engine hours left before service, counting hours already booked (migration `0002`)                                                                                           |
| `spare_part_stock`         | `spare_part`, `spare_part_movement`                                                                                                       | Stock on hand and reorder flag                                                                                                                                               |
| `machine_diesel_check`     | `machine`, `fuel_log`                                                                                                                     | Weekly fuel totals and meter-based consumption ratio                                                                                                                         |
| `machine_profit`           | `machine`, `invoice`, `invoice_line`, `job_card`, `fuel_log`, `maintenance_event`, `spare_part_movement`, `expense`                       | All-time billed income, running costs, profit, and meter hours per machine                                                                                                   |
| `operator_hours`           | `job_card`                                                                                                                                | Daily meter and clock hours per operator                                                                                                                                     |
| `operator_job`             | `operator_schedule`, `booking`, `farmer`, `field`, `village`, `rental_service`, `machine_schedule`, `machine`, `machine_type`, `job_card` | One row per job on an operator's calendar, with the farmer, field, machine and job-card state (migration `0005`)                                                             |

## Migration 0003: service hours and travel

[`0003_machine_service_budget.sql`](../db/migrations/0003_machine_service_budget.sql) adds four rules about the machine calendar.

| Object                                 | Kind                                        | Rule it enforces                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `machine_within_service_hours`         | `BEFORE` trigger on `machine_schedule`      | A job may not take an engine past its service: hours run since the last service + hours already booked + this job's work hours ≤ `service_interval_hours`. It locks the machine row first, so simultaneous bookings are checked one after the other. Raises `23514` with constraint name `machine_within_service_hours`.                                                                                                                                                                                                                                                                                      |
| `travel_fits_in_block`                 | Check on `machine_schedule`                 | `starts_at` is departure, so the drive sits inside the block and the exclusion constraint covers it; travel must be shorter than the block                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `meter_within_elapsed_time`            | Trigger `job_card_meter_span` on `job_card` | An end reading needs an end time, and the meter hours it adds cannot exceed 1.5 times the larger of the clock time and the hours booked for the machine, plus one hour. A mistyped reading such as 12450 for 1245, or 1299 for 1209, is refused, while a true reading on a job finished with the allocated end time is accepted (migration `0017`, which replaced the exact elapsed-time check of `0003`).                                                                                                                                                                                                    |
| `job_card_advances_engine_hours`       | `BEFORE` trigger on `job_card`              | Keeps `job_card.counted_engine_hours`, the hours a card added (a new card adds its hours, a correction the difference, a change of machine moves them across; not once the farmer has confirmed), which decide how much of a booking's planned time is left. Since migration `0016` the machine's record is the highest end reading seen (`greatest`), so the same cards give the same record in any order, when sent again or corrected, and a start reading more than 500 hours above the record is refused (`meter_start_matches_machine`; migration `0017` also refuses one more than 50 hours below it). |
| `job_card_history_kept`                | `BEFORE DELETE` trigger on `job_card`       | A card that has added engine hours cannot be deleted; operational history is corrected, not removed (`job_card_history_kept`, `23514`). A card the farmer has confirmed also cannot have its hours lowered or moved to another machine (`job_card_confirmed_hours_kept`), and a card that has added hours cannot move to another booking (`job_card_booking_kept`).                                                                                                                                                                                                                                           |
| `scheduled_service_is_genuine`         | `BEFORE` trigger on `maintenance_event`     | A resolved `scheduled_service` needs a reading between the last service and the meter, and a service block on the machine calendar (`service_reading_matches_meter`, `service_needs_calendar_block`, both `23514`)                                                                                                                                                                                                                                                                                                                                                                                            |
| `scheduled_service_resets_budget`      | `AFTER` trigger on `maintenance_event`      | A genuine resolved `scheduled_service` sets `last_service_engine_hours` to the reading at service                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `cancelled_booking_releases_calendar`  | `AFTER` trigger on `booking`                | Cancelling a booking cancels its machine and operator blocks, so the slots are free again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `machine_service_budget`               | View                                        | Per engine: interval, hours since service, planned hours, hours left. The booking board shows it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `machine_planned_engine_hours()`       | Function                                    | Work hours of live job blocks whose booking is open and whose job card has no end reading                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `schedule_work_hours()`                | Function                                    | A block's length minus its travel, in hours                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `rental_service.engine_hours_per_acre` | Column                                      | Sizes per-acre jobs on the calendar; only for acre-billed services                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

**Booked hours are planned, not actual.** A booking's blocks on a machine count their work time, unrounded, added up, minus the hours already counted from that booking's job card on that machine (taken off once for the booking, never below zero); the meter counts those hours instead (migration `0004`). Travel to the field is in the block but is not engine work.

**Rule for the booking service:** write the operator's job block with the same `starts_at` (departure) and `ends_at` as the machine block.

## Migration 0005: the operator in the field

[`0005_field_jobs.sql`](../db/migrations/0005_field_jobs.sql) adds the `operator_job` view for an operator's calendar and the `field_cash` table for cash collected on site. A handover must name its recipient and cannot precede collection. Cash stays separate from a farmer payment until the office receives it.

## Migration 0006: edge cases from the field

[`0006_booking_edge_cases.sql`](../db/migrations/0006_booking_edge_cases.sql) covers [issue #4](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/4). The mechanic role was already removed in `0002`.

| Object                                                                        | Kind                                           | Rule it enforces                                                                                                                                                                                      |
| ----------------------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rental_service.minimum_charge`                                               | Column                                         | The smallest bill for one job of the service, for tiny fields; `0` means none. Values are in [`0005_minimum_charge.sql`](../db/seeds/0005_minimum_charge.sql).                                        |
| `booking_takes_minimum_charge`                                                | `BEFORE INSERT OR UPDATE` trigger on `booking` | Copies the service's minimum when a booking is created or its service changes; otherwise preserves the stored snapshot, so caller updates and later service price changes do not move old bills       |
| `job_card_billable.billable_amount`                                           | View column                                    | `greatest(round(billable_quantity × quoted_rate, 2), minimum_charge)`. A 0.3-hour job at ₹1,000 an hour bills ₹1,000; invoice creation adds the SQL-calculated minimum adjustment as a separate line. |
| `booking.booked_by_name`, `booked_by_phone`                                   | Columns                                        | Who booked for the farmer (sarpanch, son, neighbour). `booked_by_is_named`: a phone needs a name. The phone must be a valid mobile.                                                                   |
| `job_card.farmer_disputed_at`                                                 | Column                                         | When the farmer refused to confirm. A disputed card is not billed until the farmer confirms; the dispute and its note stay on the card.                                                               |
| `dispute_is_explained`, `dispute_needs_finished_job`, `confirm_after_dispute` | Checks on `job_card`                           | A dispute needs the farmer's reason and a finished job; a confirmation can only come after the dispute                                                                                                |
| `job_card_open_dispute_idx`                                                   | Partial index                                  | Open disputes (disputed, not confirmed), oldest first, for the office list                                                                                                                            |
| `job_card.client_uuid`                                                        | Unique column                                  | The id the operator's phone gave the card offline. A second sync of the same card is refused (`23505`), so the app saves it once.                                                                     |

**A missing reason is now refused, not only a blank one.** The `0001` rules `override_is_explained`, `cancel_is_explained`, `downtime_is_explained`, `damage_is_explained`, `void_is_explained` and `upi_has_reference` were written as `x = 0 OR length(trim(reason)) > 0`. With no reason at all, that is `NULL`, and a `CHECK` accepts `NULL`. `0005` re-creates them, with the same names, as `x = 0 OR (reason IS NOT NULL AND length(trim(reason)) > 0)`. Write new rules the same way.

**Rule for the job-cards module:** keep `farmer_dispute_note` when the farmer confirms a disputed card; the note is the dispute's history and `dispute_is_explained` needs it.

## Migration 0007: the owner dashboard by period

`machine_profit` adds up all time. The owner asks about today, the last 7 days and a season, so `machine_profit_between(from_on, until_on)` gives the same columns between two calendar days in India (both included), plus `booked_hours` and `jobs` from the machine calendar. It is a function, not a view, because the days are its input; nothing is stored.

| Amount                | Falls on                                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Income                | The day the billed job ended, so a week shows the work done that week even when it was billed later. Void bills are left out. |
| Diesel                | When it was filled                                                                                                            |
| Repairs               | When the breakdown or service was reported, with the parts it used                                                            |
| Other costs           | The expense's date                                                                                                            |
| Meter hours           | When the job ended                                                                                                            |
| Booked hours and jobs | When the job block starts, travel left out (`schedule_work_hours()`)                                                          |

Booked hours cover implements too: a rotavator or a seed drill has no meter, so a machine is idle in a period when it has no job on the calendar and no meter hours. Over all days the money and meter hours equal `machine_profit`, and two adjacent ranges add up to the range they cover; `check_constraints.sql` proves both. The bill line that tops a small job up to its minimum charge carries its `job_card_id`, so it counts as that machine's income.

## Keeping this model current

Update the diagram, relationship notes, and view list in the same change as each new migration. Preserve the migration's actual cardinalities, including nullable and composite references. Then regenerate the [data dictionary](data-dictionary.md) with `npm run docs:dictionary` against a freshly migrated database, which covers every column and index. Follow [Documentation rules §6](documentation-rules.md#6-data-model-documentation).

## Migration 0008: several photos per job card

[`0008_job_card_photos.sql`](../db/migrations/0008_job_card_photos.sql) covers [issue #68](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/68).

| Object                               | Kind               | Rule it enforces                                                                                                                                                                       |
| ------------------------------------ | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `job_card_photo`                     | Table              | One row per photo of a finished field: the job card, the stored path (unique), when it was taken, and who uploaded it. Existing single photos were copied in as each card's first row. |
| `job_card.finished_field_photo_path` | Column (unchanged) | The card's first photo. `confirm_needs_evidence` still reads it, so a farmer cannot confirm a job with no photo.                                                                       |

**Rule for the job-cards module:** a card holds at most 10 photos (`MAX_JOB_PHOTOS`). The API checks the count in the same transaction that inserts the row, with the card locked, so two uploads at once cannot pass the limit.

## Migration 0014: inspecting a tool both ways, and the deposit money

[`0014_tool_inspection.sql`](../db/migrations/0014_tool_inspection.sql) covers [issue #89](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/89). Staff take the deposit (₹1000 for small tools) when a tool goes out, check it item by item both ways, and hand back what the deposit leaves after late days and damage. `tool_checkout_settlement` is unchanged; it still works out the refund and the shortfall.

| Object                                               | Kind    | What it holds                                                                                                                                            |
| ---------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspection_stage`, `tool_check_item`                | Enums   | `out` or `in`; and the fixed checklist: `body`, `blade_nozzle`, `tank_hose`, `accessories`, `clean`.                                                     |
| `tool_checkout.deposit_method`, `.deposit_reference` | Columns | How the deposit was paid. `deposit_is_paid`: a method exactly when the deposit is above 0. `deposit_upi_has_reference`: UPI needs a reference.           |
| `tool_checkout.refund_method`, `.refund_reference`   | Columns | How the refund was handed back. `refund_is_handed_back`: a method exactly when the refund is above 0. `refund_upi_has_reference`: UPI needs a reference. |
| `tool_inspection`                                    | Table   | One row per checkout, stage and item (the primary key, so no item twice). `problem_is_explained`: a failed item needs a note.                            |

Rows made before the migration are marked as paid and refunded in cash. **Rule for the tools module:** the checklist, the deposit or refund method, the bill and an `audit_log` row are written in the same transaction as the check-out or the return, and the API refuses a checklist that misses an item.

## Migration 0013: sessions that can be ended

[`0013_session_version.sql`](../db/migrations/0013_session_version.sql) closes two gaps found in the review of farmer logins ([issue #80](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/80)).

- `app_user.session_version` starts at 1. A session cookie carries it, and the API accepts the cookie only while the two are equal. A new PIN raises it, so every older session ends at once.
- A farmer who signs up has a closed login: `app_user.is_active` is false and `farmer_account.granted_by` is null. The office opens it with a PIN after calling the number. `farmer_account_waiting_idx` finds the ones still to call.
- The migration closes logins made by an earlier sign-up that nobody in the office had given.

## Migration 0012: payments a farmer reports

[`0012_payment_claims.sql`](../db/migrations/0012_payment_claims.sql) lets a farmer report a UPI payment for a bill (PS-24, [issue #80](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/80)).

- `payment_claim` holds what the farmer says they paid. `farmer_balance` reads `payment` only, so a claim cannot move the khata while it is `pending` or after it is `rejected`.
- Checks tie the status to its facts: a reviewed claim names who and when, an accepted claim has its `payment_id` (unique, so one claim is one payment), and a rejected claim has a reason.
- One UPI reference counts once. `payment_claim.reference` is unique and stored in capitals without spaces; the partial unique index `payment_upi_reference_key` does the same for UPI payments the office types. The index fails to build on a database that already holds one UPI reference twice: correct those payments first.

## Migration 0011: farmer logins

[`0011_farmer_accounts.sql`](../db/migrations/0011_farmer_accounts.sql) lets a farmer sign in to their own portal ([issue #80](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/80)).

- `user_role` gains `farmer`. The statement runs outside a transaction, because PostgreSQL does not allow a new enum value to be used in the transaction that adds it.
- `farmer_account` joins one login (`app_user`) to one `farmer`. The composite foreign key on `(user_id, user_role)` lets only a user with the farmer role be linked, the primary key gives a login one farmer, and `farmer_account_one_login_per_farmer` gives a farmer one login.
- `granted_by` is the office user who gave the login, or null while a sign-up waits for the office.

## Migration 0009: a service interval for each machine

[`0009_machine_service_interval.sql`](../db/migrations/0009_machine_service_interval.sql) belongs to the machinery module (PS-19).

| Object                                          | Kind     | Rule it enforces                                                                                                                                                  |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `machine.service_interval_hours`                | Column   | Hours between services for this machine, more than 0. Empty means the machine type's interval, so every existing machine behaves as before.                       |
| `machine_interval_needs_engine`                 | Trigger  | Only a machine whose type has an engine may have its own interval (`machine_interval_needs_engine`), the per-machine twin of `engine_needs_interval` on the type. |
| `machine_service_due`, `machine_service_budget` | Views    | Now read `coalesce(machine.service_interval_hours, machine_type.service_interval_hours)`. Their columns did not change.                                           |
| `check_machine_service_budget()`                | Function | The booking rule that refuses a job past the next service uses the same interval, so a machine with a shorter interval is refused sooner.                         |

**Rule for the machines module:** a service is recorded as a `service` block on the machine calendar plus a resolved `scheduled_service` maintenance event, in one transaction, because `check_scheduled_service` requires both. The reading must lie between the last service and the meter.

## Migration 0010: partners lend their equipment

[`0010_partner_equipment.sql`](../db/migrations/0010_partner_equipment.sql) covers [issue #73](https://github.com/odoo-makeaton/agri-rental-mgmt/issues/73). A partner signs up, lists the machines they own, and the owner or staff approve each listing before it can be booked.

| Object                                                                   | Kind    | Rule it enforces                                                                                                                                                                                                   |
| ------------------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `partner`                                                                | Table   | One row per partner user: village and UPI id for payouts. `(user_id, user_role)` references `app_user (id, role)` with `user_role = 'partner'`, so only a partner can be one.                                      |
| `partner_equipment`                                                      | Table   | A listing: type, make and model, quantity 1 to 20, year, registration number, condition, and for an engine the meter and last service. The last service lies within the meter and not after the day it was listed. |
| `review_names_reviewer`, `approval_sets_share`, `rejection_is_explained` | Checks  | A reviewed listing names who reviewed it and when; an approval carries the partner's share (above 0, at most 100%); a rejection carries a reason.                                                                  |
| `equipment_meter_needs_engine`, `equipment_review_is_final`              | Trigger | A meter or service only on a type with an engine; once approved or rejected, a listing and its share never change, so past earnings never move.                                                                    |
| `machine.partner_equipment_id`                                           | Column  | Each unit of an approved listing is one ordinary machine, so booking, service due and the dashboard need no change. Empty for our own fleet.                                                                       |
| `partner_payout`                                                         | Table   | Money paid to a partner: amount above 0, date, method, and a reference unless paid in cash (`payout_has_reference`).                                                                                               |
| `partner_wallet_line`                                                    | View    | Each line of a valid bill for a job a partner machine worked on: the line is split evenly between the machines on that job, and the partner earns their share of their machine's part. A void bill earns nothing.  |
| `partner_wallet`                                                         | View    | Per partner: earned, paid out, and the balance (earned less paid out).                                                                                                                                             |

**Rule for the partners module:** approving creates the machine rows and marks the listing approved in one transaction, and a payout is refused when it is more than the balance, checked with the partner row locked so two payouts at once cannot overdraw it.

## Migration 0015: staff and operator sign-up requests

[`0015_signup_requests.sql`](../db/migrations/0015_signup_requests.sql) lets staff and operators ask for an account on the sign-in page. Anyone can type a phone number, so a request never creates a login by itself: it waits for the owner.

| Object                                                                                          | Kind    | Rule it enforces                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signup_request`                                                                                | Table   | Name, phone and the role asked for (`staff` or `operator` only, so owner, partner and farmer can never come through here). No password and no `app_user` until approval: the owner calls the number and sets the password then. |
| `signup_request_one_pending_per_phone`                                                          | Index   | One waiting request per phone, so repeated sign-ups cannot pile up. A rejected phone can ask again.                                                                                                                             |
| `signup_review_names_reviewer`, `signup_approval_creates_user`, `signup_rejection_is_explained` | Checks  | A decided request names who decided and when; an approval names the account it created; a rejection carries a reason.                                                                                                           |
| `signup_operator_approval_has_wage`                                                             | Check   | An approved operator request carries the hourly wage the owner set, because `app_user` requires a wage for an operator (`operator_has_wage`).                                                                                   |
| `signup_request_review_is_final`                                                                | Trigger | A decided request never changes, and a waiting one can only be decided, not edited (name, phone and role stay as sent).                                                                                                         |

**Rule for the signups module:** approving creates the `app_user` and marks the request approved in one transaction with the request row locked, so two owners cannot approve it twice; both decisions write `audit_log`. Only the owner decides, because approving creates a login for the business's data.

## Migration 0018: sign-in sessions

[`0018_login_session.sql`](../db/migrations/0018_login_session.sql) keeps one row for each sign-in, so a refresh token can be rotated and taken back. A refresh token names its session and carries a one-time id; every refresh swaps that id.

| Object                            | Kind  | Rule it enforces                                                                                                                                                 |
| --------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `login_session`                   | Table | One signed-in browser: the user, when the sign-in began and, if it ended, when. It holds a SHA-256 of the refresh token id that may be used next, never the id.  |
| `token_hash`, `previous_hashes`   | Check | Each must be a 64-character hex SHA-256 (and at most 8 old ones are kept), so a plain token id cannot be saved by mistake.                                       |
| `login_session_previous_has_time` | Check | Swapped-out ids always come with the time of the swap, which decides whether they are still inside the two minutes two open tabs, or a lost answer, may overlap. |
| `login_session_signed_in_idx`     | Index | Lets sign-in clear sessions older than their last refreshable day.                                                                                               |

**Rule for the auth module:** a refresh swaps the id in one `UPDATE` that matches the current id, so two refreshes with the same id cannot both win. An id swapped out within the last two minutes still works and gets a fresh id, without moving the time of the swap; an older one ends the session. Logging out ends it too. A session cannot be refreshed 30 days after it began.
