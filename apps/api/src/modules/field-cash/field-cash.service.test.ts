// Proves field cash: only the operator on the job can record it, and each amount is handed over once.

import { describe, expect, it, vi } from 'vitest';
import type { FieldCashItem } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { FieldCashStore } from './field-cash.queries.ts';
import { FIELD_CASH_CHANGED, createFieldCashService } from './field-cash.service.ts';

const item: FieldCashItem = {
  id: 9,
  jobCardId: 1,
  amount: '3500.00',
  collectedAt: '2026-12-19T10:00:00.000Z',
  operatorName: 'Suresh',
  farmerName: 'Ramesh',
  handedOverAt: null,
};

function fakeStore(overrides: Partial<FieldCashStore> = {}): FieldCashStore {
  return {
    insert: vi.fn(async () => 9),
    find: async (id) => (id === 9 ? item : undefined),
    listOpen: async () => [item],
    countOpen: async () => 41,
    handOver: async (id) => id === 9,
    ...overrides,
  };
}
const ownCard = { get: vi.fn(async () => ({}) as never) };
const operator = { id: 3, role: 'operator' as const };

describe('record', () => {
  it('records the amount against the job card, with the operator from the sign-in', async () => {
    const store = fakeStore();
    expect(
      await createFieldCashService(store, ownCard, async () => {}).record(operator, {
        jobCardId: 1,
        amount: '3500',
      }),
    ).toEqual(item);
    expect(store.insert).toHaveBeenCalledWith(1, '3500', 3);
  });

  it('records nothing for a job card that is not the operator’s', async () => {
    const store = fakeStore();
    const notMine = {
      get: async () => {
        throw new HttpError(404, 'Job card not found');
      },
    };
    await expect(
      createFieldCashService(store, notMine, async () => {}).record(operator, {
        jobCardId: 1,
        amount: '3500',
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(store.insert).not.toHaveBeenCalled();
  });

  it('announces the change, and survives a lost announcement', async () => {
    const notify = vi.fn(async () => {});
    await createFieldCashService(fakeStore(), ownCard, notify).record(operator, {
      jobCardId: 1,
      amount: '3500',
    });
    expect(notify).toHaveBeenCalledWith({ name: FIELD_CASH_CHANGED, data: { id: 9 } });
    const lost = async () => {
      throw new Error('connection lost');
    };
    await expect(
      createFieldCashService(fakeStore(), ownCard, lost).record(operator, { jobCardId: 1, amount: '3500' }),
    ).resolves.toEqual(item);
  });
});

describe('listOpen', () => {
  it('describes the page with its total', async () => {
    expect(
      await createFieldCashService(fakeStore(), ownCard, async () => {}).listOpen({ page: 2, pageSize: 20 }),
    ).toMatchObject({ total: 41, pages: 3, page: 2 });
  });
});

describe('handOver', () => {
  it('hands over once, recording who received it', async () => {
    const store = fakeStore({ handOver: vi.fn(async () => true) });
    await createFieldCashService(store, ownCard, async () => {}).handOver(9, 2);
    expect(store.handOver).toHaveBeenCalledWith(9, 2);
  });

  it('answers 404 for unknown cash and 409 for cash already handed over', async () => {
    const service = createFieldCashService(fakeStore(), ownCard, async () => {});
    await expect(service.handOver(99, 2)).rejects.toMatchObject({ status: 404 });
    const done = createFieldCashService(fakeStore({ handOver: async () => false }), ownCard, async () => {});
    await expect(done.handOver(9, 2)).rejects.toMatchObject({ status: 409, code: 'CASH_HANDED_OVER' });
  });
});
