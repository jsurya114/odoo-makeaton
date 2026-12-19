// Spare part rules (PS-20): staff see stock and what to reorder before the season, and record parts that arrive.

import type { PageResult, SparePartItem, SparePartListQuery, SparePartPurchaseInput } from '@dharti/shared';
import { createPageResult } from '@dharti/shared';
import { announce, type Notifier } from '../../lib/announce.ts';
import { HttpError } from '../../lib/http-error.ts';
import type { PartsStore } from './parts.queries.ts';

export const PARTS_CHANGED = 'parts.changed';

export interface PartsService {
  list(query: SparePartListQuery): Promise<PageResult<SparePartItem>>;
  recordPurchase(id: number, input: SparePartPurchaseInput, movedBy: number): Promise<SparePartItem>;
}

export function createPartsService(store: PartsStore, notify: Notifier): PartsService {
  return {
    async list(query) {
      const [items, total] = await Promise.all([store.list(query), store.count(query)]);
      return createPageResult(items, total, query);
    },

    async recordPurchase(id, input, movedBy) {
      if (!(await store.addPurchase(id, input, movedBy))) throw new HttpError(404, 'Spare part not found');
      // The purchase is saved; a failed announcement is logged, not returned.
      await announce(notify, { name: PARTS_CHANGED, data: { id } });
      const part = await store.find(id);
      if (!part) throw new HttpError(404, 'Spare part not found');
      return part;
    },
  };
}
