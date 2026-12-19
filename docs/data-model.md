# Data model

| Field | Value |
|---|---|
| Version | 0.1 |
| Owner | Database owner (Jasil M) |
| Last updated | 19 December 2026 |
| Related documents | [Engineering standards §9](engineering-standards.md#9-database) · [Implementation plan §3](implementation-plan.md#3-database-at-a-glance) |

The source of truth is SQL: [`db/migrations/`](../db/migrations). Reference data is in [`db/seeds/`](../db/seeds), and [`db/checks/check_constraints.sql`](../db/checks/check_constraints.sql) proves the hard rules (17 checks, all passing on 19 December 2026).

This document is completed table by table as migrations land ([Documentation rules §6](documentation-rules.md#6-data-model-documentation)). Until then, [Implementation plan §3](implementation-plan.md#3-database-at-a-glance) summarises the design.
