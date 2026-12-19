// Payment service tests prove receipts publish only their identifying fields.

import { describe, expect, it, vi } from 'vitest';
import type { PaymentRecord } from './payments.queries.ts';
import { createPaymentService } from './payments.service.ts';

const payment: PaymentRecord = {
  id: 12,
  farmerId: 4,
  farmerName: 'Ramesh',
  amount: '250.00',
  method: 'upi',
  reference: 'UPI-1',
  receivedAt: '2026-12-19T12:00:00.000Z',
  receivedByName: 'Staff',
};

describe('payment service', () => {
  it('records a receipt and announces the farmer and payment ids', async () => {
    const repository = { create: vi.fn(async () => payment), list: vi.fn() };
    const notify = vi.fn(async () => undefined);
    const service = createPaymentService(repository, notify);

    await expect(
      service.record({ farmerId: 4, amount: '250.00', method: 'upi', reference: 'UPI-1' }, 2),
    ).resolves.toEqual(payment);
    expect(notify).toHaveBeenCalledWith({ name: 'payment.recorded', data: { paymentId: 12, farmerId: 4 } });
  });

  it('returns the saved payment when the announcement fails, so nobody saves it twice', async () => {
    const repository = { create: vi.fn(async () => payment), list: vi.fn() };
    const service = createPaymentService(repository, async () => {
      throw new Error('connection lost');
    });

    await expect(service.record({ farmerId: 4, amount: '250.00', method: 'cash' }, 2)).resolves.toEqual(
      payment,
    );
    expect(repository.create).toHaveBeenCalledTimes(1);
  });
});
