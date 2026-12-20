// Khata queries read farmer_balance, the single source of truth for what a farmer owes (PS-23).

import {
  createPageResult,
  getOffset,
  type KhataItem,
  type KhataListQuery,
  type PageResult,
} from '@dharti/shared';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../lib/db.ts';

export type KhataRecord = KhataItem;

export type KhataPage = PageResult<KhataRecord>;

function selectBalances(db: Kysely<Database>) {
  return db
    .selectFrom('farmer_balance as fb')
    .innerJoin('village as v', 'v.id', 'fb.village_id')
    .select([
      'fb.farmer_id as farmerId',
      'fb.full_name as fullName',
      'fb.phone as phone',
      'fb.village_id as villageId',
      'v.name as villageName',
      'v.name_hi as villageNameHi',
      // round() always sends two decimals. A numeric(12,2) cast would fail on a total larger than one amount.
      sql<string>`round(fb.total_billed, 2)::text`.as('totalBilled'),
      sql<string>`round(fb.total_paid, 2)::text`.as('totalPaid'),
      sql<string>`round(fb.balance_due, 2)::text`.as('balanceDue'),
      sql<string | null>`fb.oldest_due_on::text`.as('oldestDueOn'),
    ]);
}

function toKhataRecord(row: KhataRecord): KhataRecord {
  return { ...row, farmerId: Number(row.farmerId), villageId: Number(row.villageId) };
}

export function createKhataQueries(db: Kysely<Database>) {
  return {
    async list(query: KhataListQuery): Promise<KhataPage> {
      let balances = selectBalances(db);
      if (query.villageId !== undefined) balances = balances.where('fb.village_id', '=', query.villageId);
      if (query.owing !== undefined) {
        balances = balances.where('fb.balance_due', query.owing === 'true' ? '>' : '<=', 0);
      }
      if (query.q) {
        const search = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
        balances = balances.where((eb) =>
          eb.or([eb('fb.full_name', 'ilike', search), eb('fb.phone', 'ilike', search)]),
        );
      }

      const [rows, count] = await Promise.all([
        balances
          .orderBy('fb.balance_due', 'desc')
          .orderBy('fb.farmer_id', 'asc')
          .limit(query.pageSize)
          .offset(getOffset(query))
          .execute(),
        balances
          .clearSelect()
          .select((eb) => eb.fn.countAll().as('total'))
          .executeTakeFirstOrThrow(),
      ]);
      return createPageResult(
        rows.map((row) => toKhataRecord(row as KhataRecord)),
        Number(count.total),
        query,
      );
    },

    async get(farmerId: number): Promise<KhataRecord | undefined> {
      const row = await selectBalances(db).where('fb.farmer_id', '=', farmerId).executeTakeFirst();
      return row ? toKhataRecord(row as KhataRecord) : undefined;
    },
  };
}
