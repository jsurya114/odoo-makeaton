// Spare part rules (PS-20): staff see stock and what to reorder before the season, and record parts that arrive.

import type { PageResult, SparePartItem, SparePartListQuery, SparePartPurchaseInput } from '@dharti/shared';
import { createPageResult } from '@dharti/shared';
import type { Notifier } from '../../lib/events.ts';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import type { PartsStore } from './parts.queries.ts';

export const PARTS_CHANGED = 'parts.changed';

export interface PartsService {
  list(query: SparePartListQuery): Promise<PageResult<SparePartItem>>;
  recordPurchase(id: number, input: SparePartPurchaseInput, movedBy: number): Promise<SparePartItem>;
}

export function createPartsService(store: PartsStore, notify: Notifier): PartsService {
  // The purchase is already saved when we announce it, so a failed announcement is logged, not returned.
  async function announce(id: number): Promise<void> {
    try {
      await notify({ name: PARTS_CHANGED, data: { id } });
    } catch (error) {
      logger.warn('Could not announce a spare part change', { id, error: String(error) });
    }
  }

  return {
    async list(query) {
      const [items, total] = await Promise.all([store.list(query), store.count(query)]);
      return createPageResult(items, total, query);
    },

    async recordPurchase(id, input, movedBy) {
      if (!(await store.addPurchase(id, input, movedBy))) throw new HttpError(404, 'Spare part not found');
      await announce(id);
      const part = await store.find(id);
      if (!part) throw new HttpError(404, 'Spare part not found');
      return part;
    },
  };
}
