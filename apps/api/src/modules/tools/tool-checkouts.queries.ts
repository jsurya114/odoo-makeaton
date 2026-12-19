// Kysely access for tool checkouts and the database-owned settlement view.

import type {
  ToolCondition,
  ToolCheckoutCreateInput,
  ToolCheckoutListQuery,
  ToolCheckoutReturnInput,
} from '@dharti/shared';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../lib/db.ts';
import { withTransaction } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';
import { containsPattern } from '../../lib/search.ts';
import { assertToolUsable } from './tools.rules.ts';

export interface ToolCheckoutTerms {
  toolId: number;
  rentalServiceId: number;
  farmerGroupId: number | null;
  depositAmount: string;
  isActive: boolean;
  condition: ToolCondition;
  isTakeHome: boolean;
}

export interface ToolCheckoutRecord {
  id: number;
  toolId: number;
  toolCode: string;
  toolKind: string;
  farmerId: number;
  farmerName: string;
  bookingId: number | null;
  checkedOutAt: string;
  dueBackAt: string;
  returnedAt: string | null;
  conditionOut: string;
  conditionIn: string | null;
  damageNote: string | null;
  dailyRate: string;
  damageCharge: string;
  depositAmount: string;
  depositRefunded: string | null;
  isOverdueNow: boolean;
  lateDays: number;
  lateFee: string;
  refundDue: string;
  shortfallToKhata: string;
}

/** PostgreSQL bigint ids arrive as strings; the API contract sends numbers. */
export function toToolCheckoutRecord(row: Record<string, unknown>): ToolCheckoutRecord {
  return {
    ...(row as unknown as ToolCheckoutRecord),
    id: Number(row.id),
    farmerId: Number(row.farmerId),
    bookingId: row.bookingId === null ? null : Number(row.bookingId),
  };
}

function checkoutRows(db: Kysely<Database>) {
  return db
    .selectFrom('tool_checkout as tc')
    .innerJoin('tool as t', 't.id', 'tc.tool_id')
    .innerJoin('farmer as f', 'f.id', 'tc.farmer_id')
    .innerJoin('tool_checkout_settlement as s', 's.tool_checkout_id', 'tc.id')
    .select([
      'tc.id as id',
      'tc.tool_id as toolId',
      't.code as toolCode',
      't.kind as toolKind',
      'tc.farmer_id as farmerId',
      'f.full_name as farmerName',
      'tc.booking_id as bookingId',
      'tc.checked_out_at as checkedOutAt',
      'tc.due_back_at as dueBackAt',
      'tc.returned_at as returnedAt',
      'tc.condition_out as conditionOut',
      'tc.condition_in as conditionIn',
      'tc.damage_note as damageNote',
      'tc.daily_rate as dailyRate',
      'tc.damage_charge as damageCharge',
      'tc.deposit_amount as depositAmount',
      'tc.deposit_refunded as depositRefunded',
      's.is_overdue_now as isOverdueNow',
      's.late_days as lateDays',
      's.late_fee as lateFee',
      's.refund_due as refundDue',
      's.shortfall_to_khata as shortfallToKhata',
    ]);
}

export function createToolCheckoutQueries(db: Kysely<Database>) {
  return {
    async findCheckoutTerms(toolId: number, farmerId: number): Promise<ToolCheckoutTerms | undefined> {
      const [tool, farmer] = await Promise.all([
        db
          .selectFrom('tool as t')
          .innerJoin('rental_service as rs', 'rs.id', 't.rental_service_id')
          .select([
            't.id as toolId',
            't.is_active as isActive',
            't.condition as condition',
            'rs.id as rentalServiceId',
            'rs.is_take_home as isTakeHome',
            'rs.deposit_amount as depositAmount',
          ])
          .where('t.id', '=', toolId)
          .executeTakeFirst(),
        db.selectFrom('farmer').select('farmer_group_id').where('id', '=', farmerId).executeTakeFirst(),
      ]);

      return tool && farmer
        ? {
            toolId: Number(tool.toolId),
            rentalServiceId: Number(tool.rentalServiceId),
            farmerGroupId: farmer.farmer_group_id === null ? null : Number(farmer.farmer_group_id),
            depositAmount: String(tool.depositAmount),
            isActive: Boolean(tool.isActive),
            condition: tool.condition as ToolCondition,
            isTakeHome: Boolean(tool.isTakeHome),
          }
        : undefined;
    },

    async bookingBelongsToFarmer(bookingId: number, farmerId: number): Promise<boolean> {
      const booking = await db
        .selectFrom('booking')
        .select('id')
        .where('id', '=', bookingId)
        .where('farmer_id', '=', farmerId)
        .executeTakeFirst();
      return booking !== undefined;
    },

    async createCheckout(
      input: ToolCheckoutCreateInput,
      checkedOutBy: number,
      dailyRate: string,
      depositAmount: string,
    ) {
      return withTransaction(db, async (transaction) => {
        const row = await transaction
          .insertInto('tool_checkout')
          .values({
            tool_id: input.toolId,
            farmer_id: input.farmerId,
            booking_id: input.bookingId ?? null,
            due_back_at: input.dueBackAt,
            daily_rate: dailyRate,
            deposit_amount: depositAmount,
            condition_out: input.conditionOut,
            checked_out_by: checkedOutBy,
          })
          .returning('id')
          .executeTakeFirstOrThrow();

        // The one-open-checkout index makes this insert wait for a return in progress, so only
        // a read after it is sure to see the condition that return recorded.
        const tool = await transaction
          .selectFrom('tool')
          .select('condition')
          .where('id', '=', input.toolId)
          .executeTakeFirstOrThrow();
        assertToolUsable(tool.condition as ToolCondition);

        return Number(row.id);
      });
    },

    async listCheckouts(query: ToolCheckoutListQuery) {
      let itemsQuery = checkoutRows(db);
      let totalQuery = db
        .selectFrom('tool_checkout as tc')
        .innerJoin('tool as t', 't.id', 'tc.tool_id')
        .innerJoin('farmer as f', 'f.id', 'tc.farmer_id');

      if (query.status === 'returned') {
        itemsQuery = itemsQuery.where('tc.returned_at', 'is not', null);
        totalQuery = totalQuery.where('tc.returned_at', 'is not', null);
      } else {
        itemsQuery = itemsQuery.where('tc.returned_at', 'is', null);
        totalQuery = totalQuery.where('tc.returned_at', 'is', null);
        if (query.status === 'overdue') {
          itemsQuery = itemsQuery.where('tc.due_back_at', '<', sql`now()`);
          totalQuery = totalQuery.where('tc.due_back_at', '<', sql`now()`);
        }
      }

      if (query.q) {
        const escaped = containsPattern(query.q);
        itemsQuery = itemsQuery.where((expression) =>
          expression.or([
            expression('t.code', 'ilike', escaped),
            expression('f.full_name', 'ilike', escaped),
          ]),
        );
        totalQuery = totalQuery.where((expression) =>
          expression.or([
            expression('t.code', 'ilike', escaped),
            expression('f.full_name', 'ilike', escaped),
          ]),
        );
      }

      const [items, totalRow] = await Promise.all([
        itemsQuery
          .orderBy('tc.due_back_at', 'asc')
          .orderBy('tc.id', 'asc')
          .limit(query.pageSize)
          .offset((query.page - 1) * query.pageSize)
          .execute(),
        totalQuery
          .select((expression) => expression.fn.countAll<number>().as('total'))
          .executeTakeFirstOrThrow(),
      ]);

      return {
        items: items.map(toToolCheckoutRecord),
        total: Number(totalRow.total),
        page: query.page,
        pageSize: query.pageSize,
        pages: Math.ceil(Number(totalRow.total) / query.pageSize),
      };
    },

    async findSettlement(id: number): Promise<ToolCheckoutRecord | undefined> {
      const row = await checkoutRows(db).where('tc.id', '=', id).executeTakeFirst();
      return row ? toToolCheckoutRecord(row) : undefined;
    },

    async returnCheckout(id: number, input: ToolCheckoutReturnInput, checkedInBy: number): Promise<void> {
      await withTransaction(db, async (transaction) => {
        const existing = await transaction
          .selectFrom('tool_checkout')
          .select(['id', 'tool_id', 'returned_at'])
          .where('id', '=', id)
          .forUpdate()
          .executeTakeFirst();

        if (!existing) throw new HttpError(404, 'Tool checkout not found');
        if (existing.returned_at !== null)
          throw new HttpError(409, 'This tool has already been checked in', undefined, 'ALREADY_RETURNED');

        const updated = await transaction
          .updateTable('tool_checkout')
          .set({
            returned_at: sql`now()`,
            condition_in: input.conditionIn,
            damage_note: input.damageNote || null,
            damage_charge: input.damageCharge,
            deposit_refunded: sql`greatest(deposit_amount - greatest(ceil(extract(epoch FROM (now() - due_back_at)) / 86400), 0) * daily_rate - ${input.damageCharge}, 0)`,
            checked_in_by: checkedInBy,
          })
          .where('id', '=', id)
          .where('returned_at', 'is', null)
          .returning('id')
          .executeTakeFirst();

        if (!updated)
          throw new HttpError(409, 'This tool has already been checked in', undefined, 'ALREADY_RETURNED');

        await transaction
          .updateTable('tool')
          .set({ condition: input.conditionIn })
          .where('id', '=', existing.tool_id)
          .execute();
      });
    },
  };
}
