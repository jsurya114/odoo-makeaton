// Proves the spare part rules without a database: an unknown part is a 404 and nothing is announced.

import { describe, expect, it, vi } from 'vitest';
import type { SparePartItem } from '@dharti/shared';
import type { PartsStore } from './parts.queries.ts';
import { PARTS_CHANGED, createPartsService } from './parts.service.ts';

const belt: SparePartItem = {
  id: 4,
  partNo: 'CH-BELT-TD',
  name: 'Thresher drive belt',
  machineType: 'Combine harvester',
  onHand: 2,
  reorderLevel: 1,
  needsReorder: false,
  unitCost: '1850.00',
};

function build(store: Partial<PartsStore> = {}) {
  const notify = vi.fn(async () => {});
  const service = createPartsService(
    {
      list: async () => [belt],
      count: async () => 1,
      find: async (id) => (id === 4 ? belt : undefined),
      addPurchase: async (id) => id === 4,
      ...store,
    },
    notify,
  );
  return { service, notify };
}

describe('recordPurchase', () => {
  it('returns the part with its new stock and announces the change', async () => {
    const { service, notify } = build();
    expect(await service.recordPurchase(4, { quantity: 2, unitCost: '1850.00' }, 2)).toEqual(belt);
    expect(notify).toHaveBeenCalledWith({ name: PARTS_CHANGED, data: { id: 4 } });
  });

  it('answers 404 for a part that does not exist and announces nothing', async () => {
    const { service, notify } = build();
    await expect(service.recordPurchase(99, { quantity: 2, unitCost: '1.00' }, 2)).rejects.toMatchObject({
      status: 404,
    });
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('list', () => {
  it('returns a page with its total', async () => {
    const page = await build().service.list({ page: 1, pageSize: 20, reorderOnly: false });
    expect(page).toMatchObject({ items: [belt], total: 1, pages: 1 });
  });
});
