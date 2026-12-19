# Documentation

| Document                                          | What it covers                                                                                       |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [Requirements](requirements.md)                   | The brief as numbered requirements (`PS-n`) with owner and status                                    |
| [Implementation plan](implementation-plan.md)     | Scope, roles, hour-by-hour plan, demo script, assumptions                                            |
| [Engineering standards](engineering-standards.md) | Stack, structure, reuse, pagination, caching, database, validation, UI, security, definition of done |
| [Naming conventions](naming-conventions.md)       | Names across database, API, code and files                                                           |
| [Documentation rules](documentation-rules.md)     | Which docs exist, when they change, and how they are written                                         |
| [API reference](api.md)                           | Every route                                                                                          |
| [Data model](data-model.md)                       | Data-flow and ER diagrams, key relationships, scheduling constraints and derived views               |
| [Data dictionary](data-dictionary.md)             | Every table, column, rule, index, view and enum, generated from the schema                           |
| [Work journal](journal/README.md)                 | Append-only history of repository and database work                                                  |

Git rules are in [CONTRIBUTING.md](../CONTRIBUTING.md). The schema itself is in [`db/migrations/`](../db/migrations).
