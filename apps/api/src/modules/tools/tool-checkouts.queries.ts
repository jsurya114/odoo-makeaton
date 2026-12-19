// Kysely access for tool checkouts and the database-owned settlement view.

import type {
  AvailableTool,
  AvailableToolsQuery,
  PageResult,
  ToolCondition,
  ToolCheckoutItem,
  ToolCheckoutCreateInput,
  ToolCheckoutListQuery,
  ToolCheckoutReturnInput,
} from '@dharti/shared';
import { createPageResult, getOffset } from '@dharti/shared';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../lib/db.ts';
import { withTransaction } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';
import { containsPattern } from '../../lib/search.ts';
import { insertInvoice, readToday, type NewInvoiceLine } from '../billing/invoices.queries.ts';
import { assertToolUsable, UNUSABLE_CONDITIONS } from './tools.rules.ts';

export interface ToolCheckoutTerms {
  toolId: number;
  rentalServiceId: number;
  farmerGroupId: number | null;
  depositAmount: string;
  isActive: boolean;
  condition: ToolCondition;
  isTakeHome: boolean;
}

export type ToolCheckoutRecord = ToolCheckoutItem;

/** The bill a return made, so the service can announce it. */
export interface ToolReturnBill {
  invoiceId: number;
  farmerId: number;
}

/** PostgreSQL bigint ids arrive as strings; the API contract sends numbers. */
export function toToolCheckoutRecord(row: Record<string, unknown>): ToolCheckoutRecord {
  return {
    ...(row as unknown as ToolCheckoutRecord),
    id: Number(row.id),
    farmerId: Number(row.farmerId),
    bookingId: row.bookingId === null ? null : Number(row.bookingId),
    invoiceId: row.invoiceId === null ? null : Number(row.invoiceId),
  };
}

// The days agreed at check-out. Late days are the settlement view's, and are charged on their own.
const hireDays = sql<number>`ceil(extract(epoch FROM (tc.due_back_at - tc.checked_out_at)) / 86400)::int`;

function checkoutRows(db: Kysely<Database>) {
  return db
    .selectFrom('tool_checkout as tc')
    .innerJoin('tool as t', 't.id', 'tc.tool_id')
    .innerJoin('farmer as f', 'f.id', 'tc.farmer_id')
    .innerJoin('tool_checkout_settlement as s', 's.tool_checkout_id', 'tc.id')
    .leftJoinLateral(
      (eb) =>
        eb
          .selectFrom('invoice_line as il')
          .innerJoin('invoice as i', 'i.id', 'il.invoice_id')
          .select(['i.id', 'i.invoice_no'])
          .whereRef('il.tool_checkout_id', '=', 'tc.id')
          .where('i.is_void', '=', false)
          .limit(1)
          .as('bill'),
      (join) => join.onTrue(),
    )
    .select([
      'tc.id as id',
      'tc.tool_id as toolId',
      't.code as toolCode',
      't.kind as toolKind',
      'tc.farmer_id as farmerId',
      'f.full_name as farmerName',
      'f.phone as farmerPhone',
      'tc.booking_id as bookingId',
      'tc.checked_out_at as checkedOutAt',
      'tc.due_back_at as dueBackAt',
      'tc.returned_at as returnedAt',
      'tc.condition_out as conditionOut',
      'tc.condition_in as conditionIn',
      'tc.damage_note as damageNote',
      'tc.daily_rate as dailyRate',
      hireDays.as('hireDays'),
      sql<string>`(${hireDays} * tc.daily_rate)::text`.as('hireAmount'),
      'tc.damage_charge as damageCharge',
      'tc.deposit_amount as depositAmount',
      'tc.deposit_refunded as depositRefunded',
      's.is_overdue_now as isOverdueNow',
      's.late_days as lateDays',
      's.late_fee as lateFee',
      's.refund_due as refundDue',
      's.shortfall_to_khata as shortfallToKhata',
      'bill.id as invoiceId',
      'bill.invoice_no as invoiceNo',
    ]);
}

export function createToolCheckoutQueries(db: Kysely<Database>) {
  return {
    /** Tools that can go out now. The checkout checks again, so a tool taken meanwhile is still refused. */
    async listAvailable(query: AvailableToolsQuery): Promise<PageResult<AvailableTool>> {
      const tools = db
        .selectFrom('tool as t')
        .innerJoin('rental_service as rs', 'rs.id', 't.rental_service_id')
        .where('t.is_active', '=', true)
        .where('rs.is_take_home', '=', true)
        .where('t.condition', 'not in', UNUSABLE_CONDITIONS)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('tool_checkout as tc')
                .select('tc.id')
                .whereRef('tc.tool_id', '=', 't.id')
                .where('tc.returned_at', 'is', null),
            ),
          ),
        )
        .$if(Boolean(query.q), (qb) => qb.where('t.code', 'ilike', containsPattern(query.q!)));
      const [rows, { total }] = await Promise.all([
        tools
          .select(['t.id', 't.code', 't.kind', 't.condition', 'rs.deposit_amount as depositAmount'])
          .orderBy('t.code')
          .limit(query.pageSize)
          .offset(getOffset(query))
          .execute(),
        tools.select((eb) => eb.fn.countAll().as('total')).executeTakeFirstOrThrow(),
      ]);
      const items = rows.map((row) => ({
        ...row,
        id: Number(row.id),
        depositAmount: String(row.depositAmount),
      }));
      return createPageResult(items, Number(total), query);
    },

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
        // Tools that came back read newest first; tools still out read by the time they are due.
        itemsQuery = itemsQuery.where('tc.returned_at', 'is not', null).orderBy('tc.returned_at', 'desc');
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

    /** Takes the tool back and bills it in one transaction: the hire, and what the deposit does not cover. */
    async returnCheckout(
      id: number,
      input: ToolCheckoutReturnInput,
      checkedInBy: number,
    ): Promise<ToolReturnBill> {
      return withTransaction(db, async (transaction) => {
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

        // Read back from the settlement view, so the bill and the slip can never differ.
        const settled = await checkoutRows(transaction).where('tc.id', '=', id).executeTakeFirstOrThrow();
        const lines: NewInvoiceLine[] = [
          {
            tool_checkout_id: id,
            description: `${settled.toolCode} किराया`,
            quantity: settled.hireDays,
            unit: 'day',
            rate: String(settled.dailyRate),
          },
        ];
        if (Number(settled.shortfallToKhata) > 0)
          lines.push({
            tool_checkout_id: id,
            description: `${settled.toolCode} देरी और नुकसान, जमा राशि से ऊपर`,
            quantity: 1,
            unit: 'item',
            rate: String(settled.shortfallToKhata),
          });
        const farmerId = Number(settled.farmerId);
        const today = await readToday(transaction);
        const invoiceId = await insertInvoice(transaction, {
          farmerId,
          today,
          dueOn: today,
          createdBy: checkedInBy,
          lines,
        });
        return { invoiceId, farmerId };
      });
    },
  };
}
