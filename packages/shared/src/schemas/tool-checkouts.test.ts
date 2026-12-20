// Keeps checkout and return validation the same in web forms and the API.

import { describe, expect, it } from 'vitest';
import { TOOL_CHECK_ITEMS } from '../enums.ts';
import {
  inspectionSchema,
  toolCheckoutCreateSchema,
  toolCheckoutListQuerySchema,
  toolCheckoutReturnSchema,
} from './tool-checkouts.ts';

const allFine = TOOL_CHECK_ITEMS.map((item) => ({ item, isOk: true }));

describe('tool checkout schemas', () => {
  it('normalizes numeric ids and requires an offset timestamp and valid outbound condition', () => {
    expect(
      toolCheckoutCreateSchema.parse({
        toolId: '12',
        farmerId: 34,
        dueBackAt: '2026-12-22T12:00:00+05:30',
        conditionOut: 'good',
        inspection: allFine,
      }),
    ).toMatchObject({ toolId: 12, farmerId: 34, conditionOut: 'good', depositMethod: 'cash' });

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
    expect(toolCheckoutReturnSchema.safeParse({ conditionIn: 'damaged', inspection: allFine }).success).toBe(
      false,
    );
    expect(
      toolCheckoutReturnSchema.safeParse({
        conditionIn: 'damaged',
        damageNote: 'Cracked tank',
        inspection: allFine,
      }).success,
    ).toBe(false);
    expect(
      toolCheckoutReturnSchema.parse({
        conditionIn: 'damaged',
        damageNote: 'Cracked tank',
        damageCharge: '400.00',
        inspection: allFine,
      }),
    ).toEqual({
      conditionIn: 'damaged',
      damageNote: 'Cracked tank',
      damageCharge: '400.00',
      inspection: allFine,
      refundMethod: 'cash',
    });
  });

  it('defaults to open checkouts and refuses unsupported statuses or page sizes', () => {
    expect(toolCheckoutListQuerySchema.parse({}).status).toBe('out');
    expect(toolCheckoutListQuerySchema.safeParse({ status: 'lost' }).success).toBe(false);
    expect(toolCheckoutListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });

  it('needs every checklist item once, and a note on each problem', () => {
    expect(inspectionSchema.safeParse(allFine).success).toBe(true);
    expect(inspectionSchema.safeParse(allFine.slice(1)).success).toBe(false);
    expect(inspectionSchema.safeParse([...allFine.slice(1), allFine[1]]).success).toBe(false);
    const cracked = allFine.map((check) => (check.item === 'tank_hose' ? { ...check, isOk: false } : check));
    expect(inspectionSchema.safeParse(cracked).success).toBe(false);
    expect(
      inspectionSchema.safeParse(
        cracked.map((check) => (check.isOk ? check : { ...check, note: 'Cracked tank' })),
      ).success,
    ).toBe(true);
  });

  it('needs a UPI reference for a deposit or a refund paid by UPI', () => {
    const lend = {
      toolId: 1,
      farmerId: 2,
      dueBackAt: '2026-12-22T12:00:00+05:30',
      conditionOut: 'good',
      inspection: allFine,
    };
    expect(toolCheckoutCreateSchema.safeParse({ ...lend, depositMethod: 'upi' }).success).toBe(false);
    expect(
      toolCheckoutCreateSchema.safeParse({ ...lend, depositMethod: 'upi', depositReference: 'UTR123' })
        .success,
    ).toBe(true);
    const back = { conditionIn: 'good', inspection: allFine, refundMethod: 'upi' };
    expect(toolCheckoutReturnSchema.safeParse(back).success).toBe(false);
    expect(toolCheckoutReturnSchema.safeParse({ ...back, refundReference: 'UTR9' }).success).toBe(true);
  });
});
