// Request rules (PS-1): a contact is logged with the time it really happened, repeat contacts from one number
// join the open request instead of making another, and a call back identifies or creates the farmer.

import type {
  CallBackInput,
  MissedCallInput,
  PageResult,
  RequestCreateInput,
  RequestItem,
  RequestListQuery,
  LoggedRequest,
} from '@dharti/shared';
import { createPageResult } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import type { Notifier } from '../../lib/events.ts';
import type { FarmersService } from '../farmers/farmers.service.ts';
import type { RequestsStore } from './requests.queries.ts';

export const REQUEST_CHANGED = 'request.changed';

/** A phone's clock can be a little ahead of ours; anything further ahead is a wrong time, not a late arrival. */
export const MAX_FUTURE_MINUTES = 5;
/** A missed call older than this is not "waiting to be called back" any more; staff should log it as a walk-in or new call. */
export const MAX_AGE_DAYS = 7;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export interface RequestsService {
  list(query: RequestListQuery): Promise<PageResult<RequestItem>>;
  logMissedCall(input: MissedCallInput): Promise<LoggedRequest>;
  log(input: RequestCreateInput): Promise<LoggedRequest>;
  callBack(id: number, userId: number, input: CallBackInput): Promise<RequestItem>;
}

/** Only the part of the farmers service this module uses (interface segregation). */
export type FarmerDirectory = Pick<FarmersService, 'findIdByPhone' | 'create'>;

export function createRequestsService(
  store: RequestsStore,
  farmers: FarmerDirectory,
  notify: Notifier,
  now: () => Date = () => new Date(),
): RequestsService {
  // The request is already saved when we announce it, so a failed announcement is logged, not returned.
  async function announce(id: number): Promise<void> {
    try {
      await notify({ name: REQUEST_CHANGED, data: { id } });
    } catch (error) {
      logger.warn('Could not announce a request change', { id, error: String(error) });
    }
  }

  async function load(id: number): Promise<RequestItem> {
    const request = await store.find(id);
    if (!request) throw new HttpError(404, 'Request not found');
    return request;
  }

  function checkCallTime(calledAt: string | undefined): Date {
    const current = now();
    if (calledAt === undefined) return current;
    const time = new Date(calledAt);
    if (time.getTime() > current.getTime() + MAX_FUTURE_MINUTES * MINUTE_MS) {
      throw new HttpError(
        400,
        'The call time is in the future',
        { calledAt: 'The call time is in the future' },
        'BAD_CALL_TIME',
      );
    }
    if (time.getTime() < current.getTime() - MAX_AGE_DAYS * DAY_MS) {
      const message = `The call time is more than ${MAX_AGE_DAYS} days ago`;
      throw new HttpError(400, message, { calledAt: message }, 'BAD_CALL_TIME');
    }
    return time;
  }

  async function logContact(contact: Parameters<RequestsStore['logOrMerge']>[0]): Promise<LoggedRequest> {
    const { id, merged } = await store.logOrMerge(contact);
    await announce(id);
    return { request: await load(id), merged };
  }

  return {
    async list(query) {
      const [items, total] = await Promise.all([store.list(query, query), store.count(query)]);
      return createPageResult(items, total, query);
    },

    // PS-1: the call keeps the time it came in, not the time staff typed it, so its place in the queue is fair.
    logMissedCall: async (input) =>
      logContact({
        channel: 'missed_call',
        callerPhone: input.phone,
        receivedAt: checkCallTime(input.calledAt),
      }),

    log: (input) =>
      logContact({
        channel: input.channel,
        callerPhone: input.callerPhone,
        rentalServiceId: input.rentalServiceId,
        note: input.note,
        receivedAt: now(),
      }),

    async callBack(id, userId, input) {
      const request = await load(id);
      if (request.status !== 'new')
        throw new HttpError(409, 'This request has already been handled', undefined, 'REQUEST_HANDLED');

      let farmerId = request.farmerId ?? (await farmers.findIdByPhone(request.callerPhone));
      if (farmerId === undefined) {
        if (input.fullName === undefined || input.villageId === undefined) {
          const message = 'This number is not a farmer yet. Enter the name and village';
          throw new HttpError(400, message, { fullName: message }, 'FARMER_NEEDED');
        }
        farmerId = (
          await farmers.create({
            fullName: input.fullName,
            phone: request.callerPhone,
            villageId: input.villageId,
            preferredLanguage: 'hi',
          })
        ).id;
      }
      if (!(await store.markCalledBack(id, userId, farmerId))) {
        throw new HttpError(409, 'This request has already been handled', undefined, 'REQUEST_HANDLED');
      }
      await announce(id);
      return load(id);
    },
  };
}
