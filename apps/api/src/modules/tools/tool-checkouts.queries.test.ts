// Proves database rows match the API contract: ids are numbers and an absent booking stays null.

import { describe, expect, it } from 'vitest';
import { toToolCheckoutRecord } from './tool-checkouts.queries.ts';

describe('tool checkout rows', () => {
  it('turns bigint strings into numbers and keeps money as text', () => {
    expect(
      toToolCheckoutRecord({
        id: '5',
        farmerId: '34',
        bookingId: '9',
        invoiceId: '70',
        depositAmount: '1000.00',
      }),
    ).toMatchObject({ id: 5, farmerId: 34, bookingId: 9, invoiceId: 70, depositAmount: '1000.00' });
  });

  it('keeps a missing booking as null', () => {
    expect(
      toToolCheckoutRecord({ id: '5', farmerId: '34', bookingId: null, invoiceId: null }).bookingId,
    ).toBeNull();
  });
});
