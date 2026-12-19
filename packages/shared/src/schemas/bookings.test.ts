// Proves the booking schemas accept good input and give clear messages for bad input.

import { describe, expect, it } from 'vitest';
import { availabilityQuerySchema, bookingCreateSchema, queueJumpSchema } from './bookings.ts';

describe('availabilityQuerySchema', () => {
  it('reads query-string text into numbers', () => {
    const r = availabilityQuerySchema.parse({
      serviceId: '1',
      villageId: '12',
      startsAt: '2026-06-24T06:00:00+05:30',
      hours: '3',
    });
    expect(r).toMatchObject({ serviceId: 1, villageId: 12, hours: 3 });
  });

  it('refuses a start time with no offset and hours outside the range', () => {
    expect(
      availabilityQuerySchema.safeParse({
        serviceId: 1,
        villageId: 1,
        startsAt: '2026-06-24T06:00:00',
        hours: 3,
      }).success,
    ).toBe(false);
    expect(
      availabilityQuerySchema.safeParse({
        serviceId: 1,
        villageId: 1,
        startsAt: '2026-06-24T06:00:00+05:30',
        hours: 13,
      }).success,
    ).toBe(false);
    expect(
      availabilityQuerySchema.safeParse({
        serviceId: 1,
        villageId: 1,
        startsAt: '2026-06-24T06:00:00+05:30',
        hours: 2.7,
      }).success,
    ).toBe(false);
  });
});

describe('bookingCreateSchema', () => {
  const base = { farmerId: 1, fieldId: 2, serviceId: 1, preferredDate: '2026-06-24', estimatedQuantity: 4 };

  it('accepts a queued request and a scheduled one', () => {
    expect(bookingCreateSchema.safeParse(base).success).toBe(true);
    expect(
      bookingCreateSchema.safeParse({ ...base, slot: { startsAt: '2026-06-24T06:00:00+05:30', hours: 4 } })
        .success,
    ).toBe(true);
  });

  it('refuses a zero quantity and a made-up crop', () => {
    expect(bookingCreateSchema.safeParse({ ...base, estimatedQuantity: 0 }).success).toBe(false);
    expect(bookingCreateSchema.safeParse({ ...base, crop: 'rice' }).success).toBe(false);
  });
});

describe('queueJumpSchema', () => {
  it('needs a priority from 1 to 9 and a real reason', () => {
    expect(
      queueJumpSchema.safeParse({ priority: 1, reason: 'Sarpanch asked, sowing deadline' }).success,
    ).toBe(true);
    expect(
      queueJumpSchema.safeParse({ priority: 0, reason: 'Sarpanch asked, sowing deadline' }).success,
    ).toBe(false);
    expect(
      queueJumpSchema.safeParse({ priority: 10, reason: 'Sarpanch asked, sowing deadline' }).success,
    ).toBe(false);
    expect(queueJumpSchema.safeParse({ priority: 1, reason: '   ' }).success).toBe(false);
    expect(queueJumpSchema.safeParse({ priority: 1, reason: 'no' }).success).toBe(false);
  });
});
