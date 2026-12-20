// All SQL for payments a farmer reports. Accepting one adds a payment row and marks the claim in one transaction,
// so a claim is never accepted without its payment, and a payment is never added twice.

import { sql, type Kysely, type Transaction } from 'kysely';
import type {
  PayableDue,
  PaymentClaim,
  PaymentClaimCreateInput,
  PaymentClaimListQuery,
} from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import { withTransaction, type Database } from '../../lib/db.ts';
import { moneyText } from '../../lib/sql.ts';
import { createPaymentQueries } from '../payments/payments.queries.ts';

export interface ClaimFilter {
  farmerId?: number | undefined;
  status?: PaymentClaim['status'] | undefined;
}

export type SubmitResult =
  { outcome: 'saved'; id: number } | { outcome: 'too_much'; payable: string } | { outcome: 'used' };

export type ReviewResult =
  /** `added` is false when the office had already recorded the transfer and the claim was linked to it. */
  | { outcome: 'accepted'; farmerId: number; paymentId: number; added: boolean }
  | { outcome: 'recorded_differently'; amount: string; farmerName: string }
  | { outcome: 'rejected'; farmerId: number }
  | { outcome: 'not_found' }
  | { outcome: 'reviewed' };

/** Everything the payment claims service needs from the database. Tests replace it with a fake. */
export interface PaymentClaimsStore {
  findDue(farmerId: number): Promise<PayableDue>;
  /** Saves a claim when it fits in what the farmer still owes and the reference is new. */
  submit(farmerId: number, input: PaymentClaimCreateInput): Promise<SubmitResult>;
  list(filter: ClaimFilter, page: Pick<PaymentClaimListQuery, 'page' | 'pageSize'>): Promise<PaymentClaim[]>;
  count(filter: ClaimFilter): Promise<number>;
  find(id: number): Promise<PaymentClaim | undefined>;
  accept(id: number, reviewerId: number): Promise<ReviewResult>;
  reject(id: number, reason: string, reviewerId: number): Promise<ReviewResult>;
}

const toClaim = (row: Record<string, unknown>): PaymentClaim => ({
  id: Number(row.id),
  farmerId: Number(row.farmer_id),
  farmerName: String(row.farmer_name),
  farmerPhone: String(row.farmer_phone),
  amount: String(row.amount),
  reference: String(row.reference),
  status: row.status as PaymentClaim['status'],
  submittedAt: new Date(row.submitted_at as string).toISOString(),
  reviewedAt: row.reviewed_at ? new Date(row.reviewed_at as string).toISOString() : null,
  reviewedByName: (row.reviewed_by_name as string | null) ?? null,
  rejectReason: (row.reject_reason as string | null) ?? null,
});

function selectClaims(db: Kysely<Database>) {
  return db
    .selectFrom('payment_claim as c')
    .innerJoin('farmer as f', 'f.id', 'c.farmer_id')
    .leftJoin('app_user as u', 'u.id', 'c.reviewed_by')
    .select([
      'c.id',
      'c.farmer_id',
      'f.full_name as farmer_name',
      'f.phone as farmer_phone',
      moneyText('c.amount', 'amount'),
      'c.reference',
      'c.status',
      'c.submitted_at',
      'c.reviewed_at',
      'u.full_name as reviewed_by_name',
      'c.reject_reason',
    ]);
}

// The office types references by hand, so they are compared in capitals without spaces, as claims are stored.
const plainReference = (column: string) => sql`upper(regexp_replace(${sql.ref(column)}, '\\s', '', 'g'))`;

/**
 * The khata is the only source of what is owed. Claims still waiting are taken off so nobody pays twice, except a
 * transfer the office has already recorded for this farmer: the khata counts it.
 */
async function readDue(db: Kysely<Database>, farmerId: number): Promise<PayableDue> {
  const { rows } = await sql<{ balance_due: string; pending: string; payable: string }>`
    SELECT round(fb.balance_due, 2)::text AS balance_due,
           round(w.pending, 2)::text AS pending,
           round(greatest(fb.balance_due - w.pending, 0), 2)::text AS payable
    FROM farmer_balance fb
    CROSS JOIN (
      SELECT coalesce(sum(c.amount), 0) AS pending FROM payment_claim c
      WHERE c.farmer_id = ${farmerId} AND c.status = 'pending'
        AND NOT EXISTS (SELECT 1 FROM payment p WHERE p.farmer_id = c.farmer_id AND p.method = 'upi'
                          AND ${plainReference('p.reference')} = c.reference)
    ) w
    WHERE fb.farmer_id = ${farmerId}`.execute(db);
  const row = rows[0];
  return {
    balanceDue: row?.balance_due ?? '0.00',
    pending: row?.pending ?? '0.00',
    payable: row?.payable ?? '0.00',
  };
}

/** The UPI payment the khata already holds for a reference, whoever it was recorded for. */
function findRecorded(trx: Transaction<Database>, reference: string) {
  return trx
    .selectFrom('payment as p')
    .innerJoin('farmer as f', 'f.id', 'p.farmer_id')
    .select(['p.id', 'p.farmer_id', 'f.full_name', moneyText('p.amount', 'amount')])
    .where('p.method', '=', 'upi')
    .where(plainReference('p.reference'), '=', reference)
    .executeTakeFirst();
}

/** Locks a claim for review, so two office users cannot both decide it. */
async function lockPending(trx: Transaction<Database>, id: number) {
  const claim = await trx
    .selectFrom('payment_claim')
    .select(['farmer_id', 'status', 'reference', moneyText('amount', 'amount')])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!claim) return { outcome: 'not_found' as const };
  if (claim.status !== 'pending') return { outcome: 'reviewed' as const };
  return {
    outcome: 'pending' as const,
    farmerId: Number(claim.farmer_id),
    amount: String(claim.amount),
    reference: String(claim.reference),
  };
}

async function writeAudit(
  trx: Transaction<Database>,
  claim: { id: number; action: string; reviewerId: number; details: Record<string, string> },
): Promise<void> {
  await trx
    .insertInto('audit_log')
    .values({
      actor_id: claim.reviewerId,
      action: claim.action,
      entity: 'payment_claim',
      entity_id: claim.id,
      details: JSON.stringify(claim.details),
    })
    .execute();
}

export function createPaymentClaimsStore(db: Kysely<Database>): PaymentClaimsStore {
  return {
    findDue: (farmerId) => readDue(db, farmerId),

    submit(farmerId, { amount, reference }) {
      return withTransaction(db, async (trx): Promise<SubmitResult> => {
        // One submission at a time per farmer, so two taps cannot both fit in the same amount due.
        await trx.selectFrom('farmer').select('id').where('id', '=', farmerId).forUpdate().execute();
        // The claim table refuses a repeated reference itself; this covers one the office already recorded.
        if (await findRecorded(trx, reference)) return { outcome: 'used' };
        const { payable } = await readDue(trx, farmerId);
        const { rows } = await sql<{ fits: boolean }>`
          SELECT ${amount}::numeric <= ${payable}::numeric AS fits`.execute(trx);
        if (!rows[0]?.fits) return { outcome: 'too_much', payable };
        const row = await trx
          .insertInto('payment_claim')
          .values({ farmer_id: farmerId, amount, reference })
          .returning('id')
          .executeTakeFirstOrThrow();
        return { outcome: 'saved', id: Number(row.id) };
      });
    },

    async list(filter, page) {
      const rows = await selectClaims(db)
        .$call((qb) => (filter.farmerId ? qb.where('c.farmer_id', '=', filter.farmerId) : qb))
        .$call((qb) => (filter.status ? qb.where('c.status', '=', filter.status) : qb))
        // The office works through waiting claims oldest first; everything else reads newest first.
        .orderBy('c.id', filter.status === 'pending' ? 'asc' : 'desc')
        .limit(page.pageSize)
        .offset(getOffset(page))
        .execute();
      return rows.map(toClaim);
    },

    async count(filter) {
      const row = await db
        .selectFrom('payment_claim')
        .select((eb) => eb.fn.countAll().as('total'))
        .$call((qb) => (filter.farmerId ? qb.where('farmer_id', '=', filter.farmerId) : qb))
        .$call((qb) => (filter.status ? qb.where('status', '=', filter.status) : qb))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async find(id) {
      const row = await selectClaims(db).where('c.id', '=', id).executeTakeFirst();
      return row ? toClaim(row) : undefined;
    },

    accept(id, reviewerId) {
      return withTransaction(db, async (trx): Promise<ReviewResult> => {
        const claim = await lockPending(trx, id);
        if (claim.outcome !== 'pending') return claim;
        const { farmerId, amount, reference } = claim;
        // The office may have typed this transfer in already. The same one is linked, never added again.
        const recorded = await findRecorded(trx, reference);
        if (recorded && (Number(recorded.farmer_id) !== farmerId || recorded.amount !== amount))
          return {
            outcome: 'recorded_differently',
            amount: String(recorded.amount),
            farmerName: recorded.full_name,
          };
        const payment =
          recorded ??
          (await createPaymentQueries(trx).create(
            { farmerId, amount, method: 'upi', reference },
            reviewerId,
          ));
        const paymentId = Number(payment.id);
        await trx
          .updateTable('payment_claim')
          .set({
            status: 'accepted',
            reviewed_by: reviewerId,
            reviewed_at: sql`now()`,
            payment_id: paymentId,
          })
          .where('id', '=', id)
          .execute();
        await writeAudit(trx, {
          id,
          action: 'payment_claim_accepted',
          reviewerId,
          details: { paymentId: String(paymentId), payment: recorded ? 'already recorded' : 'added' },
        });
        return { outcome: 'accepted', farmerId, paymentId, added: !recorded };
      });
    },

    reject(id, reason, reviewerId) {
      return withTransaction(db, async (trx): Promise<ReviewResult> => {
        const claim = await lockPending(trx, id);
        if (claim.outcome !== 'pending') return claim;
        await trx
          .updateTable('payment_claim')
          .set({
            status: 'rejected',
            reviewed_by: reviewerId,
            reviewed_at: sql`now()`,
            reject_reason: reason,
          })
          .where('id', '=', id)
          .execute();
        await writeAudit(trx, { id, action: 'payment_claim_rejected', reviewerId, details: { reason } });
        return { outcome: 'rejected', farmerId: claim.farmerId };
      });
    },
  };
}
