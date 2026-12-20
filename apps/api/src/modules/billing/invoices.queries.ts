// Invoice SQL uses confirmed job-card amounts and protects each card from duplicate billing.

import {
  createPageResult,
  getOffset,
  type InvoiceCreateInput,
  type InvoiceListQuery,
  type PageResult,
} from '@dharti/shared';
import type { Kysely, Transaction } from 'kysely';
import { sql } from 'kysely';
import { withTransaction, type Database } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';

export interface InvoiceLine {
  id: number;
  jobCardId: number | null;
  description: string;
  quantity: string;
  unit: 'hour' | 'acre' | 'day' | 'item';
  rate: string;
  amount: string;
}

export interface InvoiceRecord {
  id: number;
  invoiceNo: string;
  farmerId: number;
  farmerName: string;
  farmerPhone: string;
  farmerLanguage: string;
  issuedOn: string;
  dueOn: string;
  taxNote: string;
  isVoid: boolean;
  total: string;
  lines: InvoiceLine[];
}

// Dates are read as text: pg turns a date into a JavaScript Date, which can move to another day.
const issuedOn = sql<string>`i.issued_on::text`.as('issuedOn');
const dueOn = sql<string>`i.due_on::text`.as('dueOn');

export interface InvoiceListItem {
  id: number;
  invoiceNo: string;
  farmerId: number;
  farmerName: string;
  farmerPhone: string;
  issuedOn: string;
  dueOn: string;
  isVoid: boolean;
  total: string;
}

function seasonPrefix(today: string): string {
  const [yearText, monthText] = today.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const startYear = month >= 4 ? year : year - 1;
  const endYear = (startYear + 1) % 100;
  return `DAR/${startYear}-${String(endYear).padStart(2, '0')}/`;
}

async function nextInvoiceNumber(transaction: Transaction<Database>, prefix: string): Promise<string> {
  await sql`SELECT pg_advisory_xact_lock(hashtext('dharti.invoice.number'))`.execute(transaction);
  const row = await transaction
    .selectFrom('invoice')
    .select(
      sql<number>`coalesce(max(substring(invoice_no from '[0-9]+$')::integer), 0) + 1`.as('next_number'),
    )
    .where('invoice_no', 'like', `${prefix}%`)
    .executeTakeFirstOrThrow();
  return `${prefix}${String(row.next_number).padStart(6, '0')}`;
}

export interface NewInvoiceLine {
  job_card_id?: number | string;
  tool_checkout_id?: number;
  description: string;
  quantity: number | string;
  unit: InvoiceLine['unit'];
  rate: string;
}

/** Writes a bill with the next number and its lines, inside the caller's transaction. */
export async function insertInvoice(
  transaction: Transaction<Database>,
  bill: { farmerId: number; today: string; dueOn: string; createdBy: number; lines: NewInvoiceLine[] },
): Promise<number> {
  const inserted = await transaction
    .insertInto('invoice')
    .values({
      invoice_no: await nextInvoiceNumber(transaction, seasonPrefix(bill.today)),
      farmer_id: bill.farmerId,
      due_on: bill.dueOn,
      created_by: bill.createdBy,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await transaction
    .insertInto('invoice_line')
    .values(bill.lines.map((line) => ({ ...line, invoice_id: inserted.id })))
    .execute();
  return Number(inserted.id);
}

/** The database's own date, so a bill's number and due date agree with its issue date. */
export async function readToday(db: Kysely<Database>): Promise<string> {
  const { rows } = await sql<{ today: string }>`select current_date::text as today`.execute(db);
  return rows[0]!.today;
}

async function loadInvoice(db: Kysely<Database>, id: number): Promise<InvoiceRecord | undefined> {
  const invoice = await db
    .selectFrom('invoice as i')
    .innerJoin('farmer as f', 'f.id', 'i.farmer_id')
    .select([
      'i.id as id',
      'i.invoice_no as invoiceNo',
      'i.farmer_id as farmerId',
      'f.full_name as farmerName',
      'f.phone as farmerPhone',
      'f.preferred_language as farmerLanguage',
      issuedOn,
      dueOn,
      'i.tax_note as taxNote',
      'i.is_void as isVoid',
      sql<string>`coalesce((select sum(il.amount) from invoice_line il where il.invoice_id = i.id), 0)::text`.as(
        'total',
      ),
    ])
    .where('i.id', '=', id)
    .executeTakeFirst();
  if (!invoice) return undefined;

  const lines = await db
    .selectFrom('invoice_line')
    .select(['id', 'job_card_id as jobCardId', 'description', 'quantity', 'unit', 'rate', 'amount'])
    .where('invoice_id', '=', id)
    .orderBy('id', 'asc')
    .execute();

  return {
    ...(invoice as Omit<InvoiceRecord, 'lines'>),
    id: Number(invoice.id),
    farmerId: Number(invoice.farmerId),
    lines: lines.map((line) => ({
      ...(line as InvoiceLine),
      id: Number(line.id),
      jobCardId: line.jobCardId === null ? null : Number(line.jobCardId),
    })),
  };
}

export function createInvoiceQueries(db: Kysely<Database>) {
  return {
    async create(input: InvoiceCreateInput, createdBy: number): Promise<InvoiceRecord> {
      const invoiceId = await withTransaction(db, async (transaction) => {
        await transaction
          .selectFrom('job_card')
          .select('id')
          .where('id', 'in', input.jobCardIds)
          .orderBy('id', 'asc')
          .forUpdate()
          .execute();

        const billable = await transaction
          .selectFrom('job_card_billable as b')
          .innerJoin('booking as bk', 'bk.id', 'b.booking_id')
          .innerJoin('rental_service as rs', 'rs.id', 'bk.rental_service_id')
          .select([
            'b.job_card_id as jobCardId',
            'b.farmer_id as farmerId',
            'b.billing_unit as unit',
            'b.billable_quantity as quantity',
            'b.quoted_rate as rate',
            'b.minimum_charge_adjustment as minimumAdjustment',
            sql<boolean>`b.minimum_charge_adjustment > 0`.as('hasMinimumAdjustment'),
            'rs.name_hi as description',
          ])
          .where('b.job_card_id', 'in', input.jobCardIds)
          .where('b.farmer_id', '=', input.farmerId)
          // A card with no acres or only stuck time has nothing to bill.
          .where('b.billable_quantity', '>', 0)
          .orderBy('b.job_card_id', 'asc')
          .execute();

        if (billable.length !== input.jobCardIds.length) {
          throw new HttpError(
            409,
            'Choose confirmed job cards for this farmer',
            { jobCardIds: 'Some cards are not billable' },
            'JOB_CARD_NOT_BILLABLE',
          );
        }

        const existingLines = await transaction
          .selectFrom('invoice_line as il')
          .innerJoin('invoice as i', 'i.id', 'il.invoice_id')
          .select('il.job_card_id')
          .where('il.job_card_id', 'in', input.jobCardIds)
          .where('i.is_void', '=', false)
          .execute();
        if (existingLines.length > 0) {
          throw new HttpError(
            409,
            'A selected job card is already billed',
            { jobCardIds: 'Remove billed cards' },
            'JOB_CARD_ALREADY_BILLED',
          );
        }

        const today = await readToday(transaction);
        if (input.dueOn < today) {
          throw new HttpError(400, 'The due date cannot be before today', {
            dueOn: 'Choose today or a later date',
          });
        }

        return insertInvoice(transaction, {
          farmerId: input.farmerId,
          today,
          dueOn: input.dueOn,
          createdBy,
          lines: billable.flatMap((line) => [
            {
              job_card_id: line.jobCardId,
              description: line.description,
              quantity: line.quantity,
              unit: line.unit,
              rate: line.rate,
            },
            ...(line.hasMinimumAdjustment
              ? [
                  {
                    // Linked to the job, so machine_profit counts it as that machine's income.
                    job_card_id: line.jobCardId,
                    description: `${line.description} - न्यूनतम शुल्क समायोजन`,
                    quantity: '1',
                    unit: 'item' as const,
                    rate: line.minimumAdjustment,
                  },
                ]
              : []),
          ]),
        });
      });

      const invoice = await loadInvoice(db, invoiceId);
      if (!invoice) throw new HttpError(500, 'The invoice could not be loaded');
      return invoice;
    },

    async get(id: number): Promise<InvoiceRecord | undefined> {
      return loadInvoice(db, id);
    },

    async list(query: InvoiceListQuery): Promise<PageResult<InvoiceListItem>> {
      let rows = db
        .selectFrom('invoice as i')
        .innerJoin('farmer as f', 'f.id', 'i.farmer_id')
        .select([
          'i.id as id',
          'i.invoice_no as invoiceNo',
          'i.farmer_id as farmerId',
          'f.full_name as farmerName',
          'f.phone as farmerPhone',
          issuedOn,
          dueOn,
          'i.is_void as isVoid',
          sql<string>`coalesce((select sum(il.amount) from invoice_line il where il.invoice_id = i.id), 0)::text`.as(
            'total',
          ),
        ])
        .where('i.is_void', '=', false);
      let count = db
        .selectFrom('invoice as i')
        .innerJoin('farmer as f', 'f.id', 'i.farmer_id')
        .where('i.is_void', '=', false);

      if (query.farmerId !== undefined) {
        rows = rows.where('i.farmer_id', '=', query.farmerId);
        count = count.where('i.farmer_id', '=', query.farmerId);
      }
      if (query.q) {
        const search = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
        rows = rows.where((eb) =>
          eb.or([eb('i.invoice_no', 'ilike', search), eb('f.full_name', 'ilike', search)]),
        );
        count = count.where((eb) =>
          eb.or([eb('i.invoice_no', 'ilike', search), eb('f.full_name', 'ilike', search)]),
        );
      }

      const [items, totalRow] = await Promise.all([
        rows
          .orderBy('i.issued_on', 'desc')
          .orderBy('i.id', 'desc')
          .limit(query.pageSize)
          .offset(getOffset(query))
          .execute(),
        count.select((eb) => eb.fn.countAll<number>().as('total')).executeTakeFirstOrThrow(),
      ]);
      return createPageResult(
        items.map((item) => ({
          ...(item as InvoiceListItem),
          id: Number(item.id),
          farmerId: Number(item.farmerId),
        })),
        Number(totalRow.total),
        query,
      );
    },
  };
}
