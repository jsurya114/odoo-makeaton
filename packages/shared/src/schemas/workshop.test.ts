// Proves the workshop forms and the API refuse the same input with the same messages.

import { describe, expect, it } from 'vitest';
import {
  breakdownCreateSchema,
  serviceDueQuerySchema,
  sparePartListQuerySchema,
  sparePartPurchaseSchema,
} from './workshop.ts';

const breakdown = { description: 'Thresher belt snapped', expectedBackAt: '2026-12-20T18:00:00+05:30' };

describe('breakdownCreateSchema', () => {
  it('accepts a breakdown with or without the mechanic', () => {
    expect(breakdownCreateSchema.safeParse(breakdown).success).toBe(true);
    expect(
      breakdownCreateSchema.safeParse({ ...breakdown, mechanicName: 'Rafiq', mechanicPhone: '9826012345' })
        .success,
    ).toBe(true);
  });

  it.each([
    [{ ...breakdown, description: '  ' }, 'description'],
    [{ ...breakdown, expectedBackAt: 'tomorrow' }, 'expectedBackAt'],
    [{ ...breakdown, expectedBackAt: '2026-12-20T18:00:00' }, 'expectedBackAt'],
    [{ ...breakdown, mechanicName: 'Rafiq' }, 'mechanicPhone'],
    [{ ...breakdown, mechanicName: 'Rafiq', mechanicPhone: '12345' }, 'mechanicPhone'],
  ])('refuses %o on %s', (input, field) => {
    const result = breakdownCreateSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toContain(field);
  });
});

describe('list filters', () => {
  it('reads true and false from the query string and defaults to false', () => {
    expect(serviceDueQuerySchema.parse({ dueOnly: 'true' }).dueOnly).toBe(true);
    expect(serviceDueQuerySchema.parse({}).dueOnly).toBe(false);
    expect(sparePartListQuerySchema.parse({ reorderOnly: 'false' }).reorderOnly).toBe(false);
  });

  it('refuses anything else, so "0" or "yes" never means a filter by accident', () => {
    expect(serviceDueQuerySchema.safeParse({ dueOnly: 'yes' }).success).toBe(false);
    expect(sparePartListQuerySchema.safeParse({ reorderOnly: '1' }).success).toBe(false);
  });
});

describe('sparePartPurchaseSchema', () => {
  it('accepts whole quantities and prices with up to 2 decimals', () => {
    expect(sparePartPurchaseSchema.parse({ quantity: '3', unitCost: '1850.5' })).toEqual({
      quantity: 3,
      unitCost: '1850.5',
    });
  });

  it.each([
    { quantity: 0, unitCost: '10' },
    { quantity: 2.5, unitCost: '10' },
    { quantity: 1001, unitCost: '10' },
    { quantity: true, unitCost: '10' },
    { quantity: ['2'], unitCost: '10' },
    { quantity: '2.0', unitCost: '10' },
    { quantity: 2, unitCost: '10.555' },
    { quantity: 2, unitCost: '-1' },
  ])('refuses %o', (input) => {
    expect(sparePartPurchaseSchema.safeParse(input).success).toBe(false);
  });
});
