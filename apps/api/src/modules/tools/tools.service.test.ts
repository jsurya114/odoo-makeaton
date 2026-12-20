// Proves checkout business rules, rate snapshots, settlement delegation and change events.

import { describe, expect, it, vi } from 'vitest';
import { TOOL_CHECK_ITEMS, type ToolCheckoutCreateInput } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { ToolCheckoutRecord } from './tool-checkouts.queries.ts';
import { createToolCheckoutService, type ToolCheckoutRepository } from './tools.service.ts';

const NOW = new Date('2026-12-19T12:00:00.000Z');
const allFine = TOOL_CHECK_ITEMS.map((item) => ({ item, isOk: true }));
const input: ToolCheckoutCreateInput = {
  toolId: 12,
  farmerId: 34,
  dueBackAt: '2026-12-22T12:00:00.000Z',
  conditionOut: 'good',
  inspection: allFine,
  depositMethod: 'cash',
};

const checkout: ToolCheckoutRecord = {
  id: 5,
  toolId: 12,
  toolCode: 'SPR-12',
  toolKind: 'battery_sprayer',
  farmerId: 34,
  farmerName: 'Ramesh',
  farmerPhone: '9811111111',
  bookingId: null,
  checkedOutAt: '2026-12-19T12:00:00.000Z',
  dueBackAt: '2026-12-22T12:00:00.000Z',
  returnedAt: null,
  conditionOut: 'good',
  conditionIn: null,
  damageNote: null,
  dailyRate: '300.00',
  hireDays: 3,
  hireAmount: '900.00',
  damageCharge: '0.00',
  depositAmount: '1000.00',
  depositRefunded: null,
  depositMethod: 'cash',
  depositReference: null,
  refundMethod: null,
  refundReference: null,
  inspection: [],
  isOverdueNow: false,
  lateDays: 0,
  lateFee: '0.00',
  refundDue: '1000.00',
  shortfallToKhata: '0.00',
  invoiceId: null,
  invoiceNo: null,
};

function setup(overrides: Partial<ToolCheckoutRepository> = {}) {
  const repository: ToolCheckoutRepository = {
    listAvailable: vi.fn(async (query) => ({
      items: [
        {
          id: 12,
          code: 'SPR-12',
          kind: 'battery_sprayer',
          condition: 'good' as const,
          depositAmount: '1000.00',
        },
      ],
      total: 1,
      page: query.page,
      pageSize: query.pageSize,
      pages: 1,
    })),
    findCheckoutTerms: vi.fn(async () => ({
      toolId: 12,
      rentalServiceId: 5,
      farmerGroupId: 3,
      depositAmount: '1000.00',
      isActive: true,
      condition: 'good' as const,
      isTakeHome: true,
    })),
    bookingBelongsToFarmer: vi.fn(async () => true),
    createCheckout: vi.fn(async () => checkout.id),
    listCheckouts: vi.fn(async () => ({ items: [checkout], total: 1, page: 1, pageSize: 20, pages: 1 })),
    findSettlement: vi.fn(async () => checkout),
    returnCheckout: vi.fn(async () => ({ invoiceId: 70, farmerId: 34 })),
    quote: vi.fn(async (_due, dailyRate, depositAmount) => ({
      dailyRate,
      depositAmount,
      hireDays: 3,
      hireAmount: '900.00',
    })),
    ...overrides,
  };
  const findRate = vi.fn<(...args: [number, number | null]) => Promise<string | undefined>>(
    async () => '300.00',
  );
  const notify = vi.fn(async () => undefined);
  const service = createToolCheckoutService(repository, findRate, notify, () => NOW);
  return { repository, findRate, notify, service };
}

describe('tool checkout service', () => {
  it('snapshots the current rate and configured deposit for a checkout', async () => {
    const { repository, findRate, notify, service } = setup();

    await expect(service.create(input, 8)).resolves.toEqual(checkout);

    expect(repository.findCheckoutTerms).toHaveBeenCalledWith(12, 34);
    expect(findRate).toHaveBeenCalledWith(5, 3);
    expect(repository.createCheckout).toHaveBeenCalledWith(input, 8, '300.00', '1000.00');
    expect(notify).toHaveBeenCalledWith({ name: 'tools.changed', data: { toolCheckoutId: 5, toolId: 12 } });
  });

  it('rejects a due time that is not in the future before querying or writing', async () => {
    const { repository, service } = setup();

    await expect(service.create({ ...input, dueBackAt: NOW.toISOString() }, 8)).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION',
      fields: { dueBackAt: 'Choose a future time' },
    });
    expect(repository.findCheckoutTerms).not.toHaveBeenCalled();
  });

  it('refuses inactive tools, tools that are not take-home and unknown rental rates', async () => {
    const inactive = setup({
      findCheckoutTerms: vi.fn(async () => ({
        toolId: 12,
        rentalServiceId: 5,
        farmerGroupId: null,
        depositAmount: '1000.00',
        isActive: false,
        condition: 'good' as const,
        isTakeHome: true,
      })),
    });
    await expect(inactive.service.create(input, 8)).rejects.toMatchObject({
      status: 409,
      code: 'TOOL_UNAVAILABLE',
    });
    expect(inactive.repository.createCheckout).not.toHaveBeenCalled();

    const noRate = setup({
      findCheckoutTerms: vi.fn(async () => ({
        toolId: 12,
        rentalServiceId: 5,
        farmerGroupId: null,
        depositAmount: '1000.00',
        isActive: true,
        condition: 'good' as const,
        isTakeHome: false,
      })),
    });
    await expect(noRate.service.create(input, 8)).rejects.toMatchObject({
      status: 409,
      code: 'TOOL_UNAVAILABLE',
    });
  });

  it.each(['damaged', 'lost'] as const)('refuses to check out a %s tool', async (condition) => {
    const { repository, service } = setup({
      findCheckoutTerms: vi.fn(async () => ({
        toolId: 12,
        rentalServiceId: 5,
        farmerGroupId: null,
        depositAmount: '1000.00',
        isActive: true,
        condition,
        isTakeHome: true,
      })),
    });

    await expect(service.create(input, 8)).rejects.toMatchObject({ status: 409, code: 'TOOL_UNAVAILABLE' });
    expect(repository.createCheckout).not.toHaveBeenCalled();
  });

  it('surfaces a missing rate and returns settlements through the database repository', async () => {
    const noRate = setup();
    noRate.findRate.mockResolvedValue(undefined);
    await expect(noRate.service.create(input, 8)).rejects.toBeInstanceOf(HttpError);
    expect(noRate.repository.createCheckout).not.toHaveBeenCalled();

    const returned = setup();
    const returnInput = {
      conditionIn: 'damaged' as const,
      damageNote: 'Cracked tank',
      damageCharge: '400.00',
      inspection: allFine,
      refundMethod: 'cash' as const,
    };
    await expect(returned.service.returnTool(5, returnInput, 8)).resolves.toEqual(checkout);
    expect(returned.repository.returnCheckout).toHaveBeenCalledWith(5, returnInput, 8);
    expect(returned.notify).toHaveBeenCalledWith({
      name: 'tools.changed',
      data: { toolCheckoutId: 5, toolId: 12 },
    });
    // The return made a bill, so khata screens refresh too.
    expect(returned.notify).toHaveBeenCalledWith({
      name: 'invoice.created',
      data: { invoiceId: 70, farmerId: 34 },
    });
  });

  it('keeps a saved return when the live event fails', async () => {
    const { notify, service } = setup();
    notify.mockRejectedValue(new Error('no database connection'));
    await expect(
      service.returnTool(
        5,
        { conditionIn: 'good', damageCharge: '0.00', inspection: allFine, refundMethod: 'cash' },
        8,
      ),
    ).resolves.toEqual(checkout);
  });
});
