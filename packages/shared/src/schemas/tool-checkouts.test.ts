// Keeps checkout and return validation the same in web forms and the API.

import { describe, expect, it } from 'vitest';
import {
  toolCheckoutCreateSchema,
  toolCheckoutListQuerySchema,
  toolCheckoutReturnSchema,
} from './tool-checkouts.ts';

describe('tool checkout schemas', () => {
  it('normalizes numeric ids and requires an offset timestamp and valid outbound condition', () => {
    expect(
      toolCheckoutCreateSchema.parse({
        toolId: '12',
        farmerId: 34,
        dueBackAt: '2026-12-22T12:00:00+05:30',
        conditionOut: 'good',
      }),
    ).toMatchObject({ toolId: 12, farmerId: 34, conditionOut: 'good' });

    expect(
      toolCheckoutCreateSchema.safeParse({
        toolId: 0,
        farmerId: 34,
        dueBackAt: 'tomorrow',
        conditionOut: 'damaged',
      }).success,
    ).toBe(false);
  });

  it('requires a damage note for a charge and a positive charge for damaged/lost returns', () => {
    expect(toolCheckoutReturnSchema.safeParse({ conditionIn: 'damaged' }).success).toBe(false);
    expect(
      toolCheckoutReturnSchema.safeParse({ conditionIn: 'damaged', damageNote: 'Cracked tank' }).success,
    ).toBe(false);
    expect(
      toolCheckoutReturnSchema.parse({
        conditionIn: 'damaged',
        damageNote: 'Cracked tank',
        damageCharge: '400.00',
      }),
    ).toEqual({ conditionIn: 'damaged', damageNote: 'Cracked tank', damageCharge: '400.00' });
  });

  it('defaults to open checkouts and refuses unsupported statuses or page sizes', () => {
    expect(toolCheckoutListQuerySchema.parse({}).status).toBe('out');
    expect(toolCheckoutListQuerySchema.safeParse({ status: 'lost' }).success).toBe(false);
    expect(toolCheckoutListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });
});
