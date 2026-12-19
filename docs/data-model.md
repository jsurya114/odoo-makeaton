# Data model

| Field | Value |
|---|---|
| Version | 0.1 |
| Owner | Database owner (Jasil M) |
| Last updated | 19 December 2026 |
| Related documents | [Engineering standards §9](engineering-standards.md#9-database) · [Implementation plan §3](implementation-plan.md#3-database-at-a-glance) |

The source of truth is SQL: [`db/migrations/`](../db/migrations). Reference data is in [`db/seeds/`](../db/seeds), and [`db/checks/check_constraints.sql`](../db/checks/check_constraints.sql) proves the hard rules (30 checks, all passing on 19 December 2026).

This document is completed table by table as migrations land ([Documentation rules §6](documentation-rules.md#6-data-model-documentation)). Until then, [Implementation plan §3](implementation-plan.md#3-database-at-a-glance) summarises the design.

## Migration 0002: service hours and travel

[`0002_machine_service_budget.sql`](../db/migrations/0002_machine_service_budget.sql) adds four rules about the machine calendar.

| Object | Kind | Rule it enforces |
|---|---|---|
| `machine_within_service_hours` | `BEFORE` trigger on `machine_schedule` | A job may not take an engine past its service: hours run since the last service + hours already booked + this job's work hours ≤ `service_interval_hours`. It locks the machine row first, so simultaneous bookings are checked one after the other. Raises `23514` with constraint name `machine_within_service_hours`. |
| `travel_fits_in_block` | Check on `machine_schedule` | `starts_at` is departure, so the drive sits inside the block and the exclusion constraint covers it; travel must be shorter than the block |
| `job_card_advances_engine_hours` | `AFTER` trigger on `job_card` | An end meter reading moves `machine.engine_hours` forward (never back). An overrun past the interval makes the machine due at once. |
| `scheduled_service_resets_budget` | `AFTER` trigger on `maintenance_event` | A resolved `scheduled_service` sets `last_service_engine_hours` to the reading at service |
| `machine_service_budget` | View | Per engine: interval, hours since service, planned hours, hours left. The booking board shows it. |
| `machine_planned_engine_hours()` | Function | Work hours of live job blocks whose booking is open and whose job card has no end reading |
| `schedule_work_hours()` | Function | A block's length minus its travel, in hours |
| `rental_service.engine_hours_per_acre` | Column | Sizes per-acre jobs on the calendar; only for acre-billed services |

**Booked hours are planned, not actual.** A block counts its work time until its job card has an end reading; then the meter counts instead. Blocks of cancelled or completed bookings never count.

**Rule for the booking service:** write the operator's job block with the same `starts_at` (departure) and `ends_at` as the machine block.
