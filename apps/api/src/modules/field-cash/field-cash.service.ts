// Cash an operator collected on site (PS-14): recorded against the job card, then handed over to the office.
// It is not a payment and does not touch khata; the payments module records one when the cash is received.

import type { FieldCashInput, FieldCashListQuery, FieldCashItem, PageResult } from '@dharti/shared';
import { createPageResult } from '@dharti/shared';
import type { Notifier } from '../../lib/events.ts';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import type { Actor, JobCardsService } from '../job-cards/job-cards.service.ts';
import type { FieldCashStore } from './field-cash.queries.ts';

export const FIELD_CASH_CHANGED = 'field-cash.changed';

/** Only the part of the job-cards service this module uses (interface segregation). */
export type JobCardLookup = Pick<JobCardsService, 'get'>;

export interface FieldCashService {
  record(actor: Actor, input: FieldCashInput): Promise<FieldCashItem>;
  listOpen(page: Pick<FieldCashListQuery, 'page' | 'pageSize'>): Promise<PageResult<FieldCashItem>>;
  handOver(id: number, receivedBy: number): Promise<void>;
}

export function createFieldCashService(
  store: FieldCashStore,
  jobCards: JobCardLookup,
  notify: Notifier,
): FieldCashService {
  async function announce(id: number): Promise<void> {
    try {
      await notify({ name: FIELD_CASH_CHANGED, data: { id } });
    } catch (error) {
      logger.warn('Could not announce a field cash change', { id, error: String(error) });
    }
  }

  return {
    async record(actor, input) {
      // get() answers 404 for a job card that is not this operator's, so cash cannot be put on someone else's job.
      await jobCards.get(actor, input.jobCardId);
      const id = await store.insert(input.jobCardId, input.amount, actor.id);
      await announce(id);
      const saved = await store.find(id);
      if (!saved) throw new Error(`Field cash ${id} was saved but cannot be read back`);
      return saved;
    },

    async listOpen(page) {
      const [items, total] = await Promise.all([store.listOpen(page), store.countOpen()]);
      return createPageResult(items, total, page);
    },

    async handOver(id, receivedBy) {
      if (await store.handOver(id, receivedBy)) return announce(id);
      if (!(await store.find(id))) throw new HttpError(404, 'Cash record not found');
      throw new HttpError(409, 'This cash has already been handed over', undefined, 'CASH_HANDED_OVER');
    },
  };
}
