// Proves the offline sync: drafts go out in order, a repeat is harmless, and a refusal never blocks the rest.
import { describe, expect, it, vi } from 'vitest';
import type { JobCardItem } from '@dharti/shared';
import { ApiError } from '../../../lib/api-client';
import { syncDrafts, type DraftStore, type SyncApi } from './drafts.sync';
import type { FinishDraft, JobDraft, StartDraft } from './offline.db';

const start: StartDraft = {
  clientUuid: '6f1c1d0e-8f5e-4b7a-9d6e-2a4c3b1f0a9d',
  hourMeterStart: '1200.0',
  startedAt: '2026-12-19T01:00:00.000Z',
};
const finish: FinishDraft = {
  hourMeterEnd: '1204.5',
  endedAt: '2026-12-19T05:30:00.000Z',
  areaCoveredAcres: '5.5',
  downtimeMinutes: 0,
};
const card = (id: number, hourMeterEnd: string | null = null) => ({ id, hourMeterEnd }) as JobCardItem;

function fakeStore(
  drafts: JobDraft[],
): DraftStore & { left: () => number[]; failed: () => Record<number, string> } {
  const failedBy: Record<number, string> = {};
  return {
    list: async () =>
      drafts.map((draft) => ({ ...draft, failed: failedBy[draft.bookingId] ?? draft.failed })),
    remove: async (id) =>
      void drafts.splice(
        drafts.findIndex((draft) => draft.bookingId === id),
        1,
      ),
    markFailed: async (id, message) => void (failedBy[id] = message),
    left: () => drafts.map((draft) => draft.bookingId),
    failed: () => failedBy,
  };
}

function fakeApi(overrides: Partial<SyncApi> = {}): SyncApi {
  return {
    start: vi.fn(async (bookingId: number) => card(bookingId * 10)),
    finish: vi.fn(async (id: number) => card(id, '1204.5')),
    card: vi.fn(async (id: number) => card(id, '1204.5')),
    ...overrides,
  };
}

const draft = (bookingId: number, extra: Partial<JobDraft> = {}): JobDraft => ({
  bookingId,
  savedAt: `2026-12-19T0${bookingId}:00:00Z`,
  ...extra,
});

describe('syncDrafts', () => {
  it('starts then finishes a job saved with both, and deletes the draft', async () => {
    const store = fakeStore([draft(1, { start, finish })]);
    const api = fakeApi();
    expect(await syncDrafts(store, api)).toEqual({ sent: 1, failed: 0, interrupted: false });
    expect(api.start).toHaveBeenCalledWith(1, start);
    expect(api.finish).toHaveBeenCalledWith(10, finish);
    expect(store.left()).toEqual([]);
  });

  it('sends only a finish for a job that was started online', async () => {
    const store = fakeStore([draft(2, { cardId: 77, finish })]);
    const api = fakeApi();
    await syncDrafts(store, api);
    expect(api.start).not.toHaveBeenCalled();
    expect(api.finish).toHaveBeenCalledWith(77, finish);
  });

  it('sends a start alone when the job was not finished yet', async () => {
    const api = fakeApi();
    await syncDrafts(fakeStore([draft(3, { start })]), api);
    expect(api.finish).not.toHaveBeenCalled();
  });

  it('stops at the first lost connection and keeps every draft, in order', async () => {
    const store = fakeStore([draft(1, { start }), draft(2, { start })]);
    const api = fakeApi({ start: vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))) });
    expect(await syncDrafts(store, api)).toEqual({ sent: 0, failed: 0, interrupted: true });
    expect(api.start).toHaveBeenCalledTimes(1);
    expect(store.left()).toEqual([1, 2]);
  });

  it('keeps drafts when the server errors or the session ended', async () => {
    for (const status of [500, 401]) {
      const store = fakeStore([draft(1, { start })]);
      const api = fakeApi({ start: async () => Promise.reject(new ApiError(status, 'nope')) });
      expect((await syncDrafts(store, api)).interrupted).toBe(true);
      expect(store.left()).toEqual([1]);
    }
  });

  it('marks a refused draft and carries on with the next one', async () => {
    const store = fakeStore([draft(1, { start }), draft(2, { start })]);
    const api = fakeApi({
      start: vi.fn(async (bookingId: number) => {
        if (bookingId === 1) throw new ApiError(409, 'This job already has a job card', 'JOB_STARTED');
        return card(20);
      }),
    });
    expect(await syncDrafts(store, api)).toEqual({ sent: 1, failed: 1, interrupted: false });
    expect(store.failed()).toEqual({ 1: 'This job already has a job card' });
    expect(store.left()).toEqual([1]);
  });

  it('does not try a draft again once it was refused', async () => {
    const api = fakeApi();
    await syncDrafts(fakeStore([draft(1, { start, failed: 'refused' })]), api);
    expect(api.start).not.toHaveBeenCalled();
  });

  it('treats a finish that already went through, with the same readings, as sent', async () => {
    const store = fakeStore([draft(1, { start, finish })]);
    const api = fakeApi({ finish: async () => Promise.reject(new ApiError(409, 'Already finished')) });
    expect(await syncDrafts(store, api)).toMatchObject({ sent: 1, failed: 0 });
    expect(store.left()).toEqual([]);
  });

  it('refuses a finish that was already saved with other readings', async () => {
    const store = fakeStore([draft(1, { start, finish })]);
    const api = fakeApi({
      finish: async () => Promise.reject(new ApiError(409, 'Already finished')),
      card: async (id) => card(id, '1300.0'),
    });
    expect(await syncDrafts(store, api)).toMatchObject({ sent: 0, failed: 1 });
    expect(store.left()).toEqual([1]);
  });
});
