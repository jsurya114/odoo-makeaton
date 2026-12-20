// Kysely access for tool checkouts and the database-owned settlement view.

import type {
  AvailableTool,
  AvailableToolsQuery,
  PageResult,
  ToolCondition,
  ToolCheckoutItem,
  ToolCheckoutCreateInput,
  ToolCheckInput,
  ToolCheckoutListQuery,
  ToolCheckoutReturnInput,
  ToolQuote,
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

/** Saves one stage of the checklist, inside the checkout's or the return's transaction. */
async function insertInspection(
  transaction: Kysely<Database>,
  checkoutId: number,
  stage: 'out' | 'in',
  checks: ToolCheckInput[],
) {
  await transaction
    .insertInto('tool_inspection')
    .values(
      checks.map((check) => ({
        tool_checkout_id: checkoutId,
        stage,
        item: check.item,
        is_ok: check.isOk,
        note: check.isOk ? null : (check.note ?? null),
      })),
    )
    .execute();
}

async function audit(
  transaction: Kysely<Database>,
  actorId: number,
  action: string,
  checkoutId: number,
  details: Record<string, unknown>,
) {
  await sql`INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
            VALUES (${actorId}, ${action}, 'tool_checkout', ${checkoutId}, ${JSON.stringify(details)}::jsonb)`.execute(
    transaction,
  );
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
      'tc.deposit_method as depositMethod',
      'tc.deposit_reference as depositReference',
      'tc.refund_method as refundMethod',
      'tc.refund_reference as refundReference',
      sql<ToolCheckoutItem['inspection']>`coalesce((
        SELECT json_agg(json_build_object('stage', ti.stage, 'item', ti.item, 'isOk', ti.is_ok, 'note', ti.note)
                        ORDER BY ti.stage DESC, ti.item)
        FROM tool_inspection ti WHERE ti.tool_checkout_id = tc.id), '[]'::json)`.as('inspection'),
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

    /** The hire for the days up to the return time, and the deposit, worked out here so the slip agrees. */
    async quote(dueBackAt: string, dailyRate: string, depositAmount: string): Promise<ToolQuote> {
      const { rows } = await sql<{ hireDays: number; hireAmount: string }>`
        SELECT d.days AS "hireDays", (d.days * ${dailyRate}::numeric)::numeric(10,2)::text AS "hireAmount"
        FROM (SELECT ceil(extract(epoch FROM (${dueBackAt}::timestamptz - now())) / 86400)::int AS days) AS d`.execute(
        db,
      );
      return { dailyRate, depositAmount, ...rows[0]! };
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
            // A tool with no deposit takes no payment, so it has no method to record.
            deposit_method: Number(depositAmount) > 0 ? input.depositMethod : null,
            deposit_reference: Number(depositAmount) > 0 ? (input.depositReference ?? null) : null,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        const checkoutId = Number(row.id);
        await insertInspection(transaction, checkoutId, 'out', input.inspection);
        await audit(transaction, checkedOutBy, 'tool_checkout.lend', checkoutId, {
          deposit: depositAmount,
          method: input.depositMethod,
        });

        // The one-open-checkout index makes this insert wait for a return in progress, so only
        // a read after it is sure to see the condition that return recorded.
        const tool = await transaction
          .selectFrom('tool')
          .select('condition')
          .where('id', '=', input.toolId)
          .executeTakeFirstOrThrow();
        assertToolUsable(tool.condition as ToolCondition);

        return checkoutId;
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

        // What the deposit leaves after late days and damage: the same sum as tool_checkout_settlement.
        const refund = sql`greatest(deposit_amount - greatest(ceil(extract(epoch FROM (now() - due_back_at)) / 86400), 0) * daily_rate - ${input.damageCharge}::numeric, 0)`;
        const updated = await transaction
          .updateTable('tool_checkout')
          .set({
            returned_at: sql`now()`,
            condition_in: input.conditionIn,
            damage_note: input.damageNote || null,
            damage_charge: input.damageCharge,
            deposit_refunded: refund,
            // The method is kept only when money is handed back (refund_is_handed_back).
            refund_method: sql`CASE WHEN ${refund} > 0 THEN ${input.refundMethod}::payment_method END`,
            refund_reference: sql`CASE WHEN ${refund} > 0 THEN ${input.refundReference ?? null}::text END`,
            checked_in_by: checkedInBy,
          })
          .where('id', '=', id)
          .where('returned_at', 'is', null)
          .returning('id')
          .executeTakeFirst();

        if (!updated)
          throw new HttpError(409, 'This tool has already been checked in', undefined, 'ALREADY_RETURNED');

        await insertInspection(transaction, id, 'in', input.inspection);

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
        await audit(transaction, checkedInBy, 'tool_checkout.return', id, {
          damageCharge: input.damageCharge,
          refunded: settled.depositRefunded,
          method: settled.refundMethod,
          toKhata: settled.shortfallToKhata,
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
