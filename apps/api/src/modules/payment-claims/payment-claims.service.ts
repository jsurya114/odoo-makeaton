// Rules for payments a farmer reports: they see their own bill, report only money they owe, and nothing reaches
// the khata until the office accepts it.

import type {
  FarmerBill,
  PageResult,
  PayableDue,
  PaymentClaim,
  PaymentClaimCreateInput,
  PaymentClaimListQuery,
} from '@dharti/shared';
import { createPageResult } from '@dharti/shared';
import { announce, type Notifier } from '../../lib/announce.ts';
import { HttpError } from '../../lib/http-error.ts';
import type { InvoiceRecord } from '../billing/invoices.queries.ts';
import type { PaymentClaimsStore, ReviewResult } from './payment-claims.queries.ts';

export const PAYMENT_CLAIM_CHANGED = 'payment-claim.changed';

export interface PaymentClaimsService {
  bill(userId: number, invoiceId: number): Promise<FarmerBill>;
  due(userId: number): Promise<PayableDue>;
  listMine(userId: number, query: PaymentClaimListQuery): Promise<PageResult<PaymentClaim>>;
  submit(userId: number, input: PaymentClaimCreateInput): Promise<PaymentClaim>;
  list(query: PaymentClaimListQuery): Promise<PageResult<PaymentClaim>>;
  accept(id: number, reviewerId: number): Promise<PaymentClaim>;
  reject(id: number, reason: string, reviewerId: number): Promise<PaymentClaim>;
}

export interface PaymentClaimsDeps {
  store: PaymentClaimsStore;
  /** The farmer a login belongs to. */
  findFarmerId(userId: number): Promise<number | undefined>;
  findInvoice(id: number): Promise<InvoiceRecord | undefined>;
  notify: Notifier;
}

export function createPaymentClaimsService(deps: PaymentClaimsDeps): PaymentClaimsService {
  const { store, findFarmerId, findInvoice, notify } = deps;

  async function ownFarmer(userId: number): Promise<number> {
    const farmerId = await findFarmerId(userId);
    if (farmerId === undefined)
      throw new HttpError(403, 'This login is not linked to a farmer', undefined, 'NO_FARMER');
    return farmerId;
  }

  async function listPage(farmerId: number | undefined, query: PaymentClaimListQuery) {
    const filter = { farmerId, status: query.status };
    const [items, total] = await Promise.all([store.list(filter, query), store.count(filter)]);
    return createPageResult(items, total, query);
  }

  async function changed(id: number): Promise<PaymentClaim> {
    await announce(notify, { name: PAYMENT_CLAIM_CHANGED, data: { id } });
    const claim = await store.find(id);
    if (!claim) throw new HttpError(404, 'Payment not found');
    return claim;
  }

  function assertReviewed(result: ReviewResult): void {
    if (result.outcome === 'not_found') throw new HttpError(404, 'Payment not found');
    if (result.outcome === 'reviewed')
      throw new HttpError(409, 'This payment has already been checked', undefined, 'ALREADY_REVIEWED');
    if (result.outcome === 'recorded_differently')
      throw new HttpError(
        409,
        `This reference is already in the khata as ₹${result.amount} for ${result.farmerName}. Reject this report with the reason`,
        undefined,
        'RECORDED_DIFFERENTLY',
      );
  }

  return {
    async bill(userId, invoiceId) {
      const farmerId = await ownFarmer(userId);
      const invoice = await findInvoice(invoiceId);
      if (!invoice || invoice.farmerId !== farmerId || invoice.isVoid)
        throw new HttpError(404, 'Bill not found');
      const { id, invoiceNo, issuedOn, dueOn, total } = invoice;
      const lines = invoice.lines.map(({ jobCardId: _jobCardId, ...line }) => line);
      return { id, invoiceNo, issuedOn, dueOn, total, lines };
    },

    async due(userId) {
      return store.findDue(await ownFarmer(userId));
    },

    async listMine(userId, query) {
      return listPage(await ownFarmer(userId), query);
    },

    async submit(userId, input) {
      const result = await store.submit(await ownFarmer(userId), input);
      if (result.outcome === 'used') {
        const message = 'This UPI reference has already been used';
        throw new HttpError(409, message, { reference: message }, 'REFERENCE_USED');
      }
      if (result.outcome === 'too_much') {
        const message =
          Number(result.payable) > 0
            ? `You have ₹${result.payable} left to pay`
            : 'You have nothing left to pay right now';
        throw new HttpError(400, message, { amount: message }, 'MORE_THAN_DUE');
      }
      return changed(result.id);
    },

    list: (query) => listPage(undefined, query),

    async accept(id, reviewerId) {
      const result = await store.accept(id, reviewerId);
      assertReviewed(result);
      if (result.outcome === 'accepted' && result.added)
        await announce(notify, {
          name: 'payment.recorded',
          data: { paymentId: result.paymentId, farmerId: result.farmerId },
        });
      return changed(id);
    },

    async reject(id, reason, reviewerId) {
      assertReviewed(await store.reject(id, reason, reviewerId));
      return changed(id);
    },
  };
}
