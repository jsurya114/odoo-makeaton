# Database tooling

| Field             | Value                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| Version           | 1.0                                                                                             |
| Owner             | Manoj PN                                                                                        |
| Last updated      | 19 December 2026                                                                                |
| Related documents | [Engineering standards](../docs/engineering-standards.md) · [Data model](../docs/data-model.md) |

Run these commands from the repository root.

## Getting started

Use Node 22.12 or later in the Node 22 line, and a local PostgreSQL 15 or later
server. PostgreSQL must provide `btree_gist` and `pg_trgm` (included with standard
installations). The local setup account needs permission to create databases
and extensions. These commands do not use a hosted database.

1. Install the locked dependencies:

   ```sh
   npm ci
   ```

2. Copy `.env.example` to `.env` and replace the placeholder credentials.
   `DATABASE_URL` selects the application database. `DB_ADMIN_URL` selects a local
   setup account on the same server, used to create disposable test databases.
   Keep `.env` untracked.

3. Create or reset the development database, apply migrations, load reference
   data and run the SQL constraint checks with one command:

   ```sh
   npm run db:reset -- --confirm agri_rental
   ```

   The confirmation must exactly match the database name in `DATABASE_URL`.
   Reset deletes the selected database's `public` schema and the migration ledger.
   It refuses remote hosts, maintenance databases and `NODE_ENV=production`.

4. Generate the shared Kysely types:

   ```sh
   npm run db:types
   ```

5. Run the database tooling tests, SQL guarantees, type checks and formatting:

   ```sh
   npm run check
   ```

## Database commands

| Command                                     | Behaviour                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm run db:migrate`                        | Apply pending `db/migrations/NNNN_description.sql` files in order; skip previously applied files       |
| `npm run db:reset -- --confirm agri_rental` | Create the local database if missing; drop the application schema, migrate, seed and check             |
| `npm run db:types`                          | Generate `packages/db-types/src/database-types.ts` from the live `public` schema                       |
| `npm run db:types -- --verify`              | Fail if the generated types differ from the checked-in file                                            |
| `npm run db:check`                          | Create a disposable database, migrate and seed it, run `db/checks/check_constraints.sql`, then drop it |
| `npm run check`                             | Check formatting and types; run integration tests and workspace tests                                  |

Migration names, normalized SHA-256 checksums and application timestamps are
recorded in `dharti_meta.migration`. Changed or missing applied migrations and
new files placed before applied migrations are refused. A database advisory lock
serializes migration processes. Each migration and its ledger row commit together;
a failure rolls both back and can be retried after fixing the pending file.

The runner supports the existing SQL files' outer `BEGIN`/`COMMIT` pair. New
migrations should contain only their SQL statements; the runner controls their
transaction. Seeds run in filename order during reset, rather than being replayed
by `db:migrate`. The larger demo-data generator is tracked separately in issue #3.

The SQL checks run inside a transaction that is rolled back. A failed guarantee
raises an error, so npm and CI return a nonzero status. Integration tests use
uniquely named `dharti_test_*` databases and clean up only those databases.

Import shared database types with `import type { DB } from '@dharti/db-types'`.
The generated keys use camelCase for Kysely's `CamelCasePlugin`; PostgreSQL names
stay snake_case. Numeric values remain decimal strings. Types cover application
tables and views; the migration ledger is excluded. The generator options follow
the [kysely-codegen documentation](https://github.com/RobinBlomberg/kysely-codegen).
