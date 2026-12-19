// Database access: one connection pool, and withTransaction for multi-step writes.
// Types are generated into db-types.ts by `npm run db:types` (issue #2); until then rows are loosely typed.

import { Kysely, PostgresDialect, type Transaction } from 'kysely';
import pg from 'pg';

// Replaced by the generated DB interface once db-types.ts exists.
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
