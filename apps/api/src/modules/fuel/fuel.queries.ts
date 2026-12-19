// All SQL for the fuel log. Litres and money leave SQL as exact text.

import type { Kysely } from 'kysely';
import type { FuelFillInput, FuelFillItem, FuelListQuery } from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { moneyText, numberText } from '../../lib/sql.ts';

type PageParameters = Pick<FuelListQuery, 'page' | 'pageSize'>;
type FuelFilter = Pick<FuelListQuery, 'machineId'>;

/** Everything the fuel service needs from the database. Tests replace it with a fake. */
export interface FuelStore {
  insert(fill: FuelFillInput, filledBy: number): Promise<number>;
  find(id: number): Promise<FuelFillItem | undefined>;
  /** Newest first. */
  list(filter: FuelFilter, page: PageParameters): Promise<FuelFillItem[]>;
  count(filter: FuelFilter): Promise<number>;
}

const toItem = (row: Record<string, unknown>): FuelFillItem => ({
  id: Number(row.id),
  machineId: Number(row.machine_id),
  machineCode: String(row.machine_code),
  jobCardId: row.job_card_id === null ? null : Number(row.job_card_id),
  litres: String(row.litres),
  amount: String(row.amount),
  engineHoursAtFill: String(row.engine_hours_at_fill),
  filledAt: new Date(row.filled_at as string).toISOString(),
});

export function createFuelStore(db: Kysely<Database>): FuelStore {
  const withMachine = () =>
    db
      .selectFrom('fuel_log')
      .innerJoin('machine', 'machine.id', 'fuel_log.machine_id')
      .select([
        'fuel_log.id',
        'fuel_log.machine_id',
        'machine.code as machine_code',
        'fuel_log.job_card_id',
        numberText('fuel_log.litres', 'litres'),
        moneyText('fuel_log.amount', 'amount'),
        numberText('fuel_log.engine_hours_at_fill', 'engine_hours_at_fill'),
        'fuel_log.filled_at',
      ]);

  return {
    async insert(fill, filledBy) {
      const row = await db
        .insertInto('fuel_log')
        .values({
          machine_id: fill.machineId,
          job_card_id: fill.jobCardId ?? null,
          litres: fill.litres,
          amount: fill.amount,
          engine_hours_at_fill: fill.engineHoursAtFill,
          filled_by: filledBy,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return Number(row.id);
    },

    async find(id) {
      const row = await withMachine().where('fuel_log.id', '=', id).executeTakeFirst();
      return row ? toItem(row) : undefined;
    },

    async list({ machineId }, page) {
      const rows = await withMachine()
        .$call((qb) => (machineId === undefined ? qb : qb.where('fuel_log.machine_id', '=', machineId)))
        .orderBy('fuel_log.filled_at', 'desc')
        .orderBy('fuel_log.id', 'desc')
        .limit(page.pageSize)
        .offset(getOffset(page))
        .execute();
      return rows.map(toItem);
    },

    async count({ machineId }) {
      const row = await db
        .selectFrom('fuel_log')
        .select((eb) => eb.fn.countAll().as('total'))
        .$call((qb) => (machineId === undefined ? qb : qb.where('machine_id', '=', machineId)))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },
  };
}
