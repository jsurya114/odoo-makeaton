// Hooks for working without signal: whether the phone is online, the drafts waiting to be sent, and the sender.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { JobCardItem } from '@dharti/shared';
import { ApiError, getJson, postJson } from '../../../lib/api-client';
import { jobKeys } from '../jobs.api';
import { syncDrafts, type SyncApi } from './drafts.sync';
import { draftStore, offlineUserId, onDraftsChanged, type JobDraft } from './offline.db';

const RETRY_EVERY_MS = 30_000;

/** True for a request that never got an answer (no signal), false for an answer from the server, even an error. */
export function isNetworkError(error: unknown): boolean {
  return !(error instanceof ApiError);
}

function subscribeOnline(callback: () => void): () => void {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine);
}

/** Every unsent draft, oldest first, kept up to date as drafts are saved, sent or discarded. */
export function useDrafts(): JobDraft[] {
  const [drafts, setDrafts] = useState<JobDraft[]>([]);
  useEffect(() => {
    let current = true;
    let request = 0;
    const load = () => {
      const latest = ++request;
      void draftStore
        .list()
        .then((list) => {
          if (current && latest === request) setDrafts(list);
        })
        .catch(() => undefined);
    };
    load();
    const stop = onDraftsChanged(load);
    return () => {
      current = false;
      stop();
    };
  }, []);
  return drafts;
}

const syncApi: SyncApi = {
  start: (bookingId, start) =>
    postJson<JobCardItem>('/job-cards', {
      bookingId,
      hourMeterStart: start.hourMeterStart,
      startedAt: start.startedAt,
      clientUuid: start.clientUuid,
    }),
  finish: (cardId, finish) => postJson<JobCardItem>(`/job-cards/${cardId}/finish`, finish),
  card: (cardId) => getJson<JobCardItem>(`/job-cards/${cardId}`),
};

/** Sends unsent drafts when the app opens, when signal returns, after each save, and every 30 seconds while any wait. */
export function useOfflineSync(enabled: boolean): void {
  const queryClient = useQueryClient();
  const running = useRef(false);

  const run = useCallback(async () => {
    if (running.current || !navigator.onLine) return;
    running.current = true;
    try {
      const userId = offlineUserId();
      if (userId === null) return;
      // The drafts of whoever is signed in now. If they sign out mid-send, the rest is left for them.
      const result = await syncDrafts(draftStore.forUser(userId), syncApi);
      if (result.sent > 0) await queryClient.invalidateQueries({ queryKey: jobKeys.all });
    } finally {
      running.current = false;
    }
  }, [queryClient]);

  useEffect(() => {
    if (!enabled) return;
    void run();
    const again = () => void run();
    window.addEventListener('online', again);
    const stop = onDraftsChanged(again);
    const timer = window.setInterval(again, RETRY_EVERY_MS);
    return () => {
      window.removeEventListener('online', again);
      stop();
      window.clearInterval(timer);
    };
  }, [enabled, run]);
}
