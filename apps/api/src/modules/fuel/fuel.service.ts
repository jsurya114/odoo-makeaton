// The fuel log (PS-15): a fill is recorded against a machine and, for an operator, the job they are on.
// An operator can only log fuel for the machine of their own job card, so diesel cannot be put on another job.

import type { FuelFillInput, FuelFillItem, FuelListQuery, PageResult } from '@dharti/shared';
import { createPageResult } from '@dharti/shared';
import type { Notifier } from '../../lib/events.ts';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import type { Actor, JobCardsService } from '../job-cards/job-cards.service.ts';
import type { FuelStore } from './fuel.queries.ts';

export const FUEL_CHANGED = 'fuel.changed';

/** Only the part of the job-cards service this module uses (interface segregation). */
export type JobCardLookup = Pick<JobCardsService, 'get'>;

export interface FuelService {
  record(actor: Actor, input: FuelFillInput): Promise<FuelFillItem>;
  list(query: FuelListQuery): Promise<PageResult<FuelFillItem>>;
}

export function createFuelService(store: FuelStore, jobCards: JobCardLookup, notify: Notifier): FuelService {
  async function announce(id: number): Promise<void> {
    try {
      await notify({ name: FUEL_CHANGED, data: { id } });
    } catch (error) {
      logger.warn('Could not announce a fuel change', { id, error: String(error) });
    }
  }

  return {
    async record(actor, input) {
      // An operator must name their own job. Whoever names a job, staff and owner included, must give the machine
      // that job uses: the table only checks the two ids on their own, so a mismatch would otherwise be saved.
      if (actor.role === 'operator' && input.jobCardId === undefined) {
        const message = 'Choose the job this diesel was for';
        throw new HttpError(400, message, { jobCardId: message }, 'JOB_NEEDED');
      }
      if (input.jobCardId !== undefined) {
        const card = await jobCards.get(actor, input.jobCardId);
        if (card.machineId !== input.machineId) {
          const message = 'That is not the machine of this job';
          throw new HttpError(400, message, { machineId: message }, 'WRONG_MACHINE');
        }
      }
      const id = await store.insert(input, actor.id);
      await announce(id);
      const saved = await store.find(id);
      if (!saved) throw new Error(`Fuel fill ${id} was saved but cannot be read back`);
      return saved;
    },

    async list(query) {
      const [items, total] = await Promise.all([store.list(query, query), store.count(query)]);
      return createPageResult(items, total, query);
    },
  };
}
