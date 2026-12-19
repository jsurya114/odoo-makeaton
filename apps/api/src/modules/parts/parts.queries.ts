// All SQL for spare parts. Stock is the sum of movements (the spare_part_stock view); it is never stored twice.

import { sql, type ExpressionBuilder, type Kysely } from 'kysely';
import type { SparePartItem, SparePartListQuery, SparePartPurchaseInput } from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { containsPattern } from '../../lib/search.ts';

type ListFilters = Pick<SparePartListQuery, 'q' | 'reorderOnly'>;

export interface PartsStore {
  list(query: SparePartListQuery): Promise<SparePartItem[]>;
  count(filters: ListFilters): Promise<number>;
  find(id: number): Promise<SparePartItem | undefined>;
  /** Records parts that arrived. Returns false when the part does not exist. */
  addPurchase(id: number, input: SparePartPurchaseInput, movedBy: number): Promise<boolean>;
}

const toItem = (row: Record<string, unknown>): SparePartItem => ({
  id: Number(row.id),
  partNo: String(row.part_no),
  name: String(row.name),
  machineType: String(row.machine_type),
  onHand: Number(row.on_hand),
  reorderLevel: Number(row.reorder_level),
  needsReorder: Boolean(row.needs_reorder),
  unitCost: String(row.unit_cost),
});

// One place builds the filter, so the page of rows and its count always agree.
function matchesFilters(
  eb: ExpressionBuilder<Database, 'spare_part_stock'>,
  { q, reorderOnly }: ListFilters,
) {
  const conditions = [];
  if (reorderOnly) conditions.push(eb('spare_part_stock.needs_reorder', '=', true));
  if (q) {
    const pattern = containsPattern(q);
    conditions.push(
      eb.or([
        eb('spare_part_stock.part_no', 'ilike', pattern),
        eb('spare_part_stock.name', 'ilike', pattern),
      ]),
    );
  }
  return eb.and(conditions);
}

export function createPartsStore(db: Kysely<Database>): PartsStore {
  const withDetails = () =>
    db
      .selectFrom('spare_part_stock')
      .innerJoin('spare_part as sp', 'sp.id', 'spare_part_stock.spare_part_id')
      .innerJoin('machine_type as mt', 'mt.id', 'sp.machine_type_id')
      .select([
        'sp.id',
        'sp.part_no',
        'sp.name',
        'mt.name as machine_type',
        'spare_part_stock.on_hand',
        'sp.reorder_level',
        'spare_part_stock.needs_reorder',
        sql<string>`sp.unit_cost::text`.as('unit_cost'),
      ]);

  return {
    async list(query) {
      const rows = await withDetails()
        .where((eb) => matchesFilters(eb, query))
        // Parts to reorder first, then by part number.
        .orderBy('spare_part_stock.needs_reorder', 'desc')
        .orderBy('sp.part_no')
        .limit(query.pageSize)
        .offset(getOffset(query))
        .execute();
      return rows.map(toItem);
    },

    async count(filters) {
      const row = await db
        .selectFrom('spare_part_stock')
        .select((eb) => eb.fn.countAll().as('total'))
        .where((eb) => matchesFilters(eb, filters))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async find(id) {
      const row = await withDetails().where('sp.id', '=', id).executeTakeFirst();
      return row ? toItem(row) : undefined;
    },

    async addPurchase(id, input, movedBy) {
      // Parts are never deleted, so a part found here is still there for the insert.
      const part = await db.selectFrom('spare_part').select('id').where('id', '=', id).executeTakeFirst();
      if (!part) return false;
      await db
        .insertInto('spare_part_movement')
        .values({
          spare_part_id: id,
          kind: 'purchase',
          quantity: input.quantity,
          unit_cost: input.unitCost,
          moved_by: movedBy,
        })
        .execute();
      return true;
    },
  };
}
