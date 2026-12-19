// Sends the jobs saved without signal. Kept free of the database and the network so it can be tested on its own:
// it is given a store to read drafts from and an api to send them with.
import type { JobCardItem } from '@dharti/shared';
import { ApiError } from '../../../lib/api-client';
import type { FinishDraft, JobDraft, StartDraft } from './offline.db';

export interface DraftStore {
  list(): Promise<JobDraft[]>;
  remove(bookingId: number): Promise<void>;
  markFailed(bookingId: number, message: string): Promise<void>;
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
    try {
      await sendOne(draft, api);
      await store.remove(draft.bookingId);
      result.sent += 1;
    } catch (error: unknown) {
      if (!isRefusal(error)) {
        // No signal, a server error or a signed-out session: keep everything and try again later, in order.
        result.interrupted = true;
        return result;
      }
      await store.markFailed(draft.bookingId, error.message);
      result.failed += 1;
    }
  }
  return result;
}

async function sendOne(draft: JobDraft, api: SyncApi): Promise<void> {
  // The same uuid makes a start that already reached the server (its answer was lost) return its card again.
  const cardId = draft.start ? (await api.start(draft.bookingId, draft.start)).id : draft.cardId;
  if (cardId === undefined || !draft.finish) return;
  try {
    await api.finish(cardId, draft.finish);
  } catch (error: unknown) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    // Already finished. If it holds the readings in this draft, an earlier try got through and nothing is lost.
    const card = await api.card(cardId);
    if (card.hourMeterEnd !== draft.finish.hourMeterEnd) throw error;
  }
}
