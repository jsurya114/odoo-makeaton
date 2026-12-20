// Sends the jobs saved without signal. Kept free of the database and the network so it can be tested on its own:
// it is given a store to read drafts from and an api to send them with.
import type { JobCardItem } from '@dharti/shared';
import { ApiError } from '../../../lib/api-client';
import type { FinishDraft, JobDraft, StartDraft } from './offline.db';

export interface DraftStore {
  /** False once the person these drafts belong to has signed out or someone else signed in. */
  active(): boolean;
  list(): Promise<JobDraft[]>;
  /** Reads and replaces one draft in a single step: return the new draft, null to delete it, undefined to leave it. */
  settle(
    bookingId: number,
    change: (current: JobDraft | undefined) => JobDraft | null | undefined,
  ): Promise<void>;
}

export interface SyncApi {
  start(bookingId: number, start: StartDraft): Promise<JobCardItem>;
  finish(cardId: number, finish: FinishDraft): Promise<JobCardItem>;
  card(cardId: number): Promise<JobCardItem>;
}

export type SyncResult = {
  sent: number;
  /** Drafts the server refused; they stay on the phone, marked, for the operator to read and discard. */
  failed: number;
  /** True when sending stopped early (no signal, server trouble or signed out) and should be tried again. */
  interrupted: boolean;
};

/** A problem that will not fix itself by waiting: the server understood the draft and said no. */
function isRefusal(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 401;
}

export async function syncDrafts(store: DraftStore, api: SyncApi): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, failed: 0, interrupted: false };
  for (const draft of await store.list()) {
    if (draft.failed) continue;
    // Never send one person's draft under another person's session.
    if (!store.active()) {
      result.interrupted = true;
      return result;
    }
    try {
      const cardId = await sendOne(draft, api, store.active);
      if (!store.active()) {
        result.interrupted = true;
        return result;
      }
      // The operator may have saved more on this job while it was being sent: only what was sent is taken off.
      await store.settle(draft.bookingId, (current) => afterSent(current, draft, cardId));
      result.sent += 1;
    } catch (error: unknown) {
      if (!store.active() || !isRefusal(error)) {
        // No signal, a server error or a signed-out session: keep everything and try again later, in order.
        result.interrupted = true;
        return result;
      }
      // A draft changed since it was read has not been refused yet, so it is left to be tried again.
      await store.settle(draft.bookingId, (current) =>
        current?.revision === draft.revision ? { ...current, failed: error.message } : undefined,
      );
      result.failed += 1;
    }
  }
  return result;
}

/**
 * What stays on the phone after `sent` (the draft as it was read) went to the server. Nothing, when the draft
 * is unchanged. Otherwise the newer work: a start that went out is now a known card, and a finish that went
 * out is dropped only if it is the one that was sent.
 */
export function afterSent(
  current: JobDraft | undefined,
  sent: JobDraft,
  cardId: number | undefined,
): JobDraft | null {
  if (!current || current.revision === sent.revision) return null;
  const finishSent = sent.finish !== undefined && sameValue(current.finish, sent.finish);
  const finishLeft = finishSent ? undefined : current.finish;
  const startSent = sameValue(current.start, sent.start);
  if (finishLeft === undefined && startSent) return null;
  return {
    ...current,
    cardId: cardId ?? current.cardId,
    start: startSent ? undefined : current.start,
    finish: finishLeft,
  };
}

async function sendOne(draft: JobDraft, api: SyncApi, active: () => boolean): Promise<number | undefined> {
  // The same uuid makes a start that already reached the server (its answer was lost) return its card again.
  const cardId = draft.start ? (await api.start(draft.bookingId, draft.start)).id : draft.cardId;
  if (!active() || cardId === undefined || !draft.finish) return cardId;
  try {
    await api.finish(cardId, draft.finish);
  } catch (error: unknown) {
    if (!active() || !(error instanceof ApiError) || error.status !== 409) throw error;
    // Already finished. Only if the saved card holds every value in this draft did an earlier try get through.
    if (!sameFinish(await api.card(cardId), draft.finish)) throw error;
  }
  return cardId;
}

/** Drafts come back from the database as new objects, so they are compared by what they hold. */
function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Decimal text without the zeros that do not change it: "1204.50" and "1204.5" are the same reading. */
function normalizeDecimal(value: string | null): string {
  if (value === null) return '';
  const text = value.trim();
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

function sameFinish(card: JobCardItem, finish: FinishDraft): boolean {
  return (
    normalizeDecimal(card.hourMeterEnd) === normalizeDecimal(finish.hourMeterEnd) &&
    normalizeDecimal(card.areaCoveredAcres) === normalizeDecimal(finish.areaCoveredAcres) &&
    card.downtimeMinutes === finish.downtimeMinutes &&
    // The API keeps a reason only when there was stuck time.
    (card.downtimeReason ?? '') === (finish.downtimeMinutes > 0 ? (finish.downtimeReason ?? '') : '') &&
    card.endedAt !== null &&
    new Date(card.endedAt).getTime() === new Date(finish.endedAt).getTime()
  );
}
