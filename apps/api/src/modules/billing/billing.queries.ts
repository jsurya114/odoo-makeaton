// SQL for the shared current-rate lookup used by rental modules.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../lib/db.ts';

export type RateFinder = (
  rentalServiceId: number,
  farmerGroupId: number | null,
) => Promise<string | undefined>;

export function createRateFinder(db: Kysely<Database>): RateFinder {
  return async (rentalServiceId, farmerGroupId) => {
    let query = db
      .selectFrom('rate_card')
      .select('rate')
      .where('rental_service_id', '=', rentalServiceId)
      .where('valid_from', '<=', sql`CURRENT_DATE`);

    query = query.where((expression) =>
      expression.or([expression('valid_to', 'is', null), expression('valid_to', '>=', sql`CURRENT_DATE`)]),
    );

    if (farmerGroupId === null) {
      query = query.where('farmer_group_id', 'is', null);
    } else {
      query = query.where((expression) =>
        expression.or([
          expression('farmer_group_id', '=', farmerGroupId),
          expression('farmer_group_id', 'is', null),
        ]),
      );
    }

    const row = await query
      .orderBy(sql<number>`CASE WHEN farmer_group_id IS NULL THEN 0 ELSE farmer_group_id END`, 'desc')
      .orderBy('valid_from', 'desc')
      .executeTakeFirst();

    return row ? String(row.rate) : undefined;
  };
}
