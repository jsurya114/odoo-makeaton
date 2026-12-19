// Shared billing schemas prevent invalid and duplicate money operations at the boundary.

import { describe, expect, it } from 'vitest';
import {
  invoiceCreateSchema,
  khataListQuerySchema,
  paymentCreateSchema,
  paymentListQuerySchema,
} from './billing.ts';

describe('invoice schemas', () => {
  it('accepts a bounded set of unique confirmed card ids and a valid due date', () => {
    expect(invoiceCreateSchema.parse({ farmerId: 2, jobCardIds: [4, 7], dueOn: '2026-12-21' })).toEqual({
      farmerId: 2,
      jobCardIds: [4, 7],
      dueOn: '2026-12-21',
    });
    expect(
      invoiceCreateSchema.safeParse({ farmerId: 2, jobCardIds: [4, 4], dueOn: '2026-12-21' }).success,
    ).toBe(false);
    expect(invoiceCreateSchema.safeParse({ farmerId: 2, jobCardIds: [], dueOn: '2026-12-21' }).success).toBe(
      false,
    );
    expect(
      invoiceCreateSchema.safeParse({ farmerId: true, jobCardIds: [4], dueOn: '2026-12-21' }).success,
    ).toBe(false);
  });
});

describe('payment schemas', () => {
  it('accepts cash and bank receipts and requires a reference for UPI', () => {
    expect(paymentCreateSchema.parse({ farmerId: '2', amount: '250.50', method: 'cash' })).toMatchObject({
      amount: '250.50',
    });
    expect(paymentCreateSchema.safeParse({ farmerId: 2, amount: '10', method: 'upi' }).success).toBe(false);
    expect(
      paymentCreateSchema.parse({ farmerId: 2, amount: '10', method: 'upi', reference: '  UPI-1 ' })
        .reference,
    ).toBe('UPI-1');
    expect(paymentCreateSchema.safeParse({ farmerId: 2, amount: '0.00', method: 'cash' }).success).toBe(
      false,
    );
    expect(paymentCreateSchema.safeParse({ farmerId: 2, amount: '1.009', method: 'cash' }).success).toBe(
      false,
    );
  });

  it('uses a bounded cursor feed and standard offset filters for khata', () => {
    expect(paymentListQuerySchema.parse({}).limit).toBe(20);
    expect(paymentListQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(khataListQuerySchema.parse({ page: '2', villageId: '5', owing: 'true' })).toMatchObject({
      page: 2,
      villageId: 5,
      owing: 'true',
    });
  });
});
