// All SQL for cash collected in the field. The farmer's name is read through the job card and its booking.

import { sql, type Kysely } from 'kysely';
import type { FieldCashItem, FieldCashListQuery } from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { moneyText } from '../../lib/sql.ts';

type PageParameters = Pick<FieldCashListQuery, 'page' | 'pageSize'>;

/** Everything the field-cash service needs from the database. Tests replace it with a fake. */
export interface FieldCashStore {
  insert(jobCardId: number, amount: string, collectedBy: number): Promise<number>;
  find(id: number): Promise<FieldCashItem | undefined>;
  /** Cash still with operators, oldest first. */
  listOpen(page: PageParameters): Promise<FieldCashItem[]>;
  countOpen(): Promise<number>;
  /** Moves open cash to handed over. Returns false when it was not open any more. */
  handOver(id: number, receivedBy: number): Promise<boolean>;
}

const toItem = (row: Record<string, unknown>): FieldCashItem => ({
  id: Number(row.id),
  jobCardId: Number(row.job_card_id),
  amount: String(row.amount),
  collectedAt: new Date(row.collected_at as string).toISOString(),
  operatorName: String(row.operator_name),
  farmerName: String(row.farmer_name),
  handedOverAt: row.handed_over_at ? new Date(row.handed_over_at as string).toISOString() : null,
});

export function createFieldCashStore(db: Kysely<Database>): FieldCashStore {
  const withNames = () =>
    db
      .selectFrom('field_cash')
      .innerJoin('app_user', 'app_user.id', 'field_cash.collected_by')
      // Through the booking, not the operator_job view: that view follows live schedules, and cash must stay
      // listed (and handed over) even if a schedule is later removed.
      .innerJoin('job_card', 'job_card.id', 'field_cash.job_card_id')
      .innerJoin('booking', 'booking.id', 'job_card.booking_id')
      .innerJoin('farmer', 'farmer.id', 'booking.farmer_id')
      .select([
        'field_cash.id',
        'field_cash.job_card_id',
        moneyText('field_cash.amount', 'amount'),
        'field_cash.collected_at',
        'app_user.full_name as operator_name',
        'farmer.full_name as farmer_name',
        'field_cash.handed_over_at',
      ]);

  return {
    async insert(jobCardId, amount, collectedBy) {
      const row = await db
        .insertInto('field_cash')
        .values({ job_card_id: jobCardId, amount, collected_by: collectedBy })
        .returning('id')
        .executeTakeFirstOrThrow();
      return Number(row.id);
    },

    async find(id) {
      const row = await withNames().where('field_cash.id', '=', id).executeTakeFirst();
      return row ? toItem(row) : undefined;
    },

    async listOpen(page) {
      const rows = await withNames()
        .where('field_cash.handed_over_at', 'is', null)
        .orderBy('field_cash.collected_at')
        .orderBy('field_cash.id')
        .limit(page.pageSize)
        .offset(getOffset(page))
        .execute();
      return rows.map(toItem);
    },

    async countOpen() {
      const row = await db
        .selectFrom('field_cash')
        .select((eb) => eb.fn.countAll().as('total'))
        .where('handed_over_at', 'is', null)
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async handOver(id, receivedBy) {
      const row = await db
        .updateTable('field_cash')
        .set({ handed_over_at: sql`now()`, handed_over_to: receivedBy })
        .where('id', '=', id)
        .where('handed_over_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },
  };
}
