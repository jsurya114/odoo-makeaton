// Proves the booking schemas accept good input and give clear messages for bad input.

import { describe, expect, it } from 'vitest';
import {
  availabilityQuerySchema,
  bookingCreateSchema,
  breakdownSchema,
  cancelSchema,
  leaveSchema,
  queueJumpSchema,
  rescheduleSchema,
} from './bookings.ts';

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

describe('cancel, reschedule, leave and breakdown schemas', () => {
  it('need a real reason to cancel', () => {
    expect(cancelSchema.safeParse({ reason: 'Farmer called, rain damage' }).success).toBe(true);
    expect(cancelSchema.safeParse({ reason: '  ' }).success).toBe(false);
  });

  it('take a slot to reschedule', () => {
    expect(
      rescheduleSchema.safeParse({ slot: { startsAt: '2026-06-25T06:00:00+05:30', hours: 3 } }).success,
    ).toBe(true);
    expect(rescheduleSchema.safeParse({ slot: { startsAt: 'tomorrow', hours: 3 } }).success).toBe(false);
  });

  it('need leave that ends after it starts', () => {
    const ok = { from: '2026-06-25T00:00:00+05:30', to: '2026-06-26T00:00:00+05:30' };
    expect(leaveSchema.parse(ok).reassign).toBe(false);
    expect(leaveSchema.safeParse({ from: ok.to, to: ok.from }).success).toBe(false);
  });

  it('default a breakdown to 24 hours and cap it at 10 days', () => {
    expect(breakdownSchema.parse({ description: 'Gearbox broke' }).hours).toBe(24);
    expect(breakdownSchema.safeParse({ description: 'Gearbox broke', hours: 300 }).success).toBe(false);
    expect(breakdownSchema.safeParse({ description: '', hours: 5 }).success).toBe(false);
  });
});
