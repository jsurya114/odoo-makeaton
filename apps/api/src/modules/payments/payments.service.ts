// Payment records represent receipts against a farmer's overall khata balance.

import type { PaymentCreateInput, PaymentListQuery } from '@dharti/shared';
import type { PaymentCursorPage, PaymentRecord } from './payments.queries.ts';

export interface PaymentRepository {
  create(input: PaymentCreateInput, receivedBy: number): Promise<PaymentRecord>;
  list(query: PaymentListQuery): Promise<PaymentCursorPage>;
}

export type PaymentService = ReturnType<typeof createPaymentService>;

export function createPaymentService(
  repository: PaymentRepository,
  notify: (event: { name: string; data: unknown }) => Promise<void>,
) {
  return {
    async record(input: PaymentCreateInput, receivedBy: number): Promise<PaymentRecord> {
      const payment = await repository.create(input, receivedBy);
      await notify({ name: 'payment.recorded', data: { paymentId: payment.id, farmerId: payment.farmerId } });
      return payment;
    },

    list(query: PaymentListQuery) {
      return repository.list(query);
    },
  };
}
