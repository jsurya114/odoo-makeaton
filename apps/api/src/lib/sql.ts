// Column helpers that make the database hand money, meters and calendar dates over as exact text.
// A numeric read as a float loses its decimals, and a date read as a JavaScript Date moves a day when
// converted to UTC on an IST server (standards section 4), so these values never become numbers or Dates.

import { sql } from 'kysely';

/** A numeric(12,2) amount as "1000.00". */
export const moneyText = (column: string, alias: string) =>
  sql<string>`${sql.ref(column)}::numeric(12,2)::text`.as(alias);

/** Any numeric column as exact text, for example a meter reading "1204.5". */
export const numberText = <Value extends string | null = string>(column: string, alias: string) =>
  sql<Value>`${sql.ref(column)}::text`.as(alias);

/** A date column as "2026-12-20". */
export const dateText = <Value extends string | null>(column: string, alias: string) =>
  sql<Value>`${sql.ref(column)}::text`.as(alias);
