// Payment queries record khata receipts (PS-24) and read them as a stable cursor feed.

import type { CursorPageResult, PaymentCreateInput, PaymentListQuery } from '@dharti/shared';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';

export interface PaymentRecord {
  id: number;
  farmerId: number;
  farmerName: string;
  amount: string;
  method: string;
  reference: string | null;
  receivedAt: string;
  receivedByName: string;
}

export type PaymentCursorPage = CursorPageResult<PaymentRecord>;

interface PaymentCursor {
  /** PostgreSQL's own text with microseconds. A JavaScript Date would round it and skip rows. */
  receivedAt: string;
  id: number;
}

interface PaymentRow extends Omit<PaymentRecord, 'receivedAt'> {
  receivedAt: Date;
  cursorAt: string;
}

export function encodePaymentCursor(cursor: PaymentCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodePaymentCursor(encoded: string): PaymentCursor {
  try {
    const value = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<PaymentCursor>;
    if (
      typeof value.receivedAt === 'string' &&
      !Number.isNaN(Date.parse(value.receivedAt)) &&
      typeof value.id === 'number' &&
      Number.isSafeInteger(value.id) &&
      value.id > 0
    ) {
      return { receivedAt: value.receivedAt, id: value.id };
    }
  } catch {
    // A malformed cursor gets the same refusal as any other bad cursor.
  }
  throw new HttpError(
    400,
    'The payment cursor is invalid',
    { cursor: 'Load the payment list again' },
    'BAD_CURSOR',
  );
}

function selectPayments(db: Kysely<Database>) {
  return db
    .selectFrom('payment as p')
    .innerJoin('farmer as f', 'f.id', 'p.farmer_id')
    .innerJoin('app_user as u', 'u.id', 'p.received_by')
    .select([
      'p.id as id',
      'p.farmer_id as farmerId',
      'f.full_name as farmerName',
      'p.amount as amount',
      'p.method as method',
      'p.reference as reference',
      'p.received_at as receivedAt',
      sql<string>`p.received_at::text`.as('cursorAt'),
      'u.full_name as receivedByName',
    ]);
}

function toPaymentRecord({ cursorAt: _cursorAt, ...row }: PaymentRow): PaymentRecord {
  return {
    ...row,
    id: Number(row.id),
    farmerId: Number(row.farmerId),
    receivedAt: row.receivedAt.toISOString(),
  };
}

export function createPaymentQueries(db: Kysely<Database>) {
  return {
    async create(input: PaymentCreateInput, receivedBy: number): Promise<PaymentRecord> {
      const inserted = await db
        .insertInto('payment')
        .values({
          farmer_id: input.farmerId,
          amount: input.amount,
          method: input.method,
          reference: input.reference || null,
          received_by: receivedBy,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const row = await selectPayments(db).where('p.id', '=', inserted.id).executeTakeFirstOrThrow();
      return toPaymentRecord(row as PaymentRow);
    },

    async list(query: PaymentListQuery): Promise<PaymentCursorPage> {
      let payments = selectPayments(db);
      if (query.farmerId !== undefined) payments = payments.where('p.farmer_id', '=', query.farmerId);
      if (query.cursor !== undefined) {
        const cursor = decodePaymentCursor(query.cursor);
        payments = payments.where(
          sql<boolean>`(p.received_at, p.id) < (${cursor.receivedAt}::timestamptz, ${cursor.id})`,
        );
      }

      // The extra row only proves there is a next page; it is not sent.
      const rows = (await payments
        .orderBy('p.received_at', 'desc')
        .orderBy('p.id', 'desc')
        .limit(query.limit + 1)
        .execute()) as PaymentRow[];
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: page.map(toPaymentRecord),
        nextCursor:
          last && rows.length > query.limit
            ? encodePaymentCursor({ receivedAt: last.cursorAt, id: Number(last.id) })
            : null,
      };
    },
  };
}
