// Sign-up rules for staff and operators: asking never gives access and carries no password, because nobody can prove
// on a form that a phone is theirs. The request waits for the owner, who calls the number, then approves it (setting
// the password they give on that call, and an operator's hourly wage) or rejects it with a reason. Whether a phone
// already has an account is never revealed to the person asking.

import type {
  PageResult,
  SignupApproveInput,
  SignupListQuery,
  SignupRejectInput,
  SignupRequestInput,
  SignupRequestItem,
} from '@dharti/shared';
import { createPageResult, getOffset } from '@dharti/shared';
import { announce, type Notifier } from '../../lib/announce.ts';
import { HttpError } from '../../lib/http-error.ts';
import type { DecideResult, SignupsStore } from './signups.queries.ts';

export const SIGNUP_REQUEST_CHANGED = 'signup_request.changed';

export interface SignupsService {
  request(input: SignupRequestInput): Promise<void>;
  list(query: SignupListQuery): Promise<PageResult<SignupRequestItem>>;
  approve(id: number, reviewerId: number, input: SignupApproveInput): Promise<SignupRequestItem>;
  reject(id: number, reviewerId: number, input: SignupRejectInput): Promise<SignupRequestItem>;
}

export interface SignupsDeps {
  store: SignupsStore;
  notify: Notifier;
  hashSecret(secret: string): Promise<string>;
}

export function createSignupsService({ store, notify, hashSecret }: SignupsDeps): SignupsService {
  async function afterDecision(id: number, result: DecideResult): Promise<SignupRequestItem> {
    if (result.outcome === 'not_found') throw new HttpError(404, 'Request not found');
    if (result.outcome === 'reviewed')
      throw new HttpError(409, 'This request has already been decided', undefined, 'ALREADY_REVIEWED');
    if (result.outcome === 'needs_wage')
      throw new HttpError(400, 'Enter the operator’s hourly wage', { hourlyWage: 'Enter the hourly wage' });
    await announce(notify, { name: SIGNUP_REQUEST_CHANGED, data: { id } });
    const item = await store.find(id);
    if (!item) throw new HttpError(404, 'Request not found');
    return item;
  }

  return {
    async request(input) {
      const result = await store.create({
        fullName: input.fullName,
        phone: input.phone,
        role: input.role,
      });
      if (result.outcome === 'full')
        throw new HttpError(503, 'Too many requests are waiting. Try again later', undefined, 'SIGNUPS_FULL');
      if (result.outcome === 'created') await announce(notify, { name: SIGNUP_REQUEST_CHANGED, data: {} });
    },

    async list(query) {
      const [items, total] = await Promise.all([
        store.list(query.status, query.pageSize, getOffset(query)),
        store.count(query.status),
      ]);
      return createPageResult(items, total, query);
    },

    async approve(id, reviewerId, input) {
      const passwordHash = await hashSecret(input.password);
      return afterDecision(id, await store.approve(id, reviewerId, passwordHash, input.hourlyWage ?? null));
    },

    async reject(id, reviewerId, input) {
      return afterDecision(id, await store.reject(id, reviewerId, input.reason));
    },
  };
}
