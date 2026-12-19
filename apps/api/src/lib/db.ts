// Database access: one connection pool, and withTransaction for multi-step writes.
// The generated row types are in @dharti/shared/db-types (`npm run db:types`). Rows stay loosely typed here until
// each module's queries are moved to `Kysely<DB>` in its own PR, so this change does not touch other modules.

import { Kysely, PostgresDialect, type Transaction } from 'kysely';
import pg from 'pg';

// Switch to `DB` (import type { DB } from '@dharti/shared/db-types') when every module's queries type-check.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Database = any;

export function createDb(connectionString: string): Kysely<Database> {
  return new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString, max: 10 }) }),
  });
}

export async function withTransaction<T>(
  db: Kysely<Database>,
  work: (trx: Transaction<Database>) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(work);
}
