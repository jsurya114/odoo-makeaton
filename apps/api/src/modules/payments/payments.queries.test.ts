// Cursor tests prove that paging keeps the database's microseconds and refuses altered cursors.

import { describe, expect, it } from 'vitest';
import { decodePaymentCursor, encodePaymentCursor } from './payments.queries.ts';

describe('payment cursor', () => {
  it('keeps microseconds, so receipts in the same millisecond are not skipped', () => {
    const cursor = { receivedAt: '2026-12-19 17:12:34.359614+05:30', id: 12 };
    expect(decodePaymentCursor(encodePaymentCursor(cursor))).toEqual(cursor);
  });

  it.each([
    'not-a-cursor',
    Buffer.from('null').toString('base64url'),
    encodePaymentCursor({ receivedAt: 'yesterday', id: 1 }),
    encodePaymentCursor({ receivedAt: '2026-12-19 17:12:34+05:30', id: -1 }),
  ])('refuses the malformed cursor %s', (cursor) => {
    expect(() => decodePaymentCursor(cursor)).toThrow('The payment cursor is invalid');
  });
});
