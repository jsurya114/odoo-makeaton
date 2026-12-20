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
/** The card as the server holds it once the finish in `finish` was saved; `changes` give it other values. */
const card = (id: number, changes: Partial<JobCardItem> = {}) =>
  ({
    id,
    hourMeterEnd: '1204.50',
    areaCoveredAcres: '5.50',
    downtimeMinutes: 0,
    downtimeReason: null,
    endedAt: '2026-12-19T05:30:00+00:00',
    ...changes,
  }) as JobCardItem;

type FakeStore = DraftStore & {
  left: () => number[];
  get: (id: number) => JobDraft | undefined;
  save: (draft: JobDraft) => void;
  signOut: () => void;
};

/**
 * Behaves like one person's drafts on the phone: settle reads and replaces a draft in one step, and once that
 * person signs out (or someone else signs in) the store is inactive and changes nothing.
 */
function fakeStore(initial: JobDraft[]): FakeStore {
  const drafts = new Map(initial.map((draft) => [draft.bookingId, structuredClone(draft)]));
  let signedIn = true;
  return {
    active: () => signedIn,
    list: async () => (signedIn ? [...drafts.values()].map((draft) => structuredClone(draft)) : []),
    settle: async (id, change) => {
      if (!signedIn) return;
      const next = change(structuredClone(drafts.get(id)));
      if (next === null) drafts.delete(id);
      else if (next !== undefined) drafts.set(id, next);
    },
    left: () => [...drafts.keys()],
    get: (id) => drafts.get(id),
    save: (draft) => void drafts.set(draft.bookingId, structuredClone(draft)),
    signOut: () => {
      signedIn = false;
    },
  };
}

function fakeApi(overrides: Partial<SyncApi> = {}): SyncApi {
  return {
    start: vi.fn(async (bookingId: number) => card(bookingId * 10)),
    finish: vi.fn(async (id: number) => card(id)),
    card: vi.fn(async (id: number) => card(id)),
    ...overrides,
  };
}

const draft = (bookingId: number, extra: Partial<JobDraft> = {}): JobDraft => ({
  bookingId,
  savedAt: `2026-12-19T0${bookingId}:00:00Z`,
  revision: 1,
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
    expect(store.get(1)?.failed).toBe('This job already has a job card');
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
      card: async (id) => card(id, { hourMeterEnd: '1300.0' }),
    });
    expect(await syncDrafts(store, api)).toMatchObject({ sent: 0, failed: 1 });
    expect(store.left()).toEqual([1]);
  });

  it('refuses a finish saved with the same end meter but another area, downtime or time', async () => {
    const others: Partial<JobCardItem>[] = [
      { areaCoveredAcres: '4.00' },
      { downtimeMinutes: 20 },
      { downtimeReason: 'stuck' },
      { endedAt: '2026-12-19T06:30:00+00:00' },
    ];
    for (const other of others) {
      const store = fakeStore([draft(1, { start, finish })]);
      const api = fakeApi({
        finish: async () => Promise.reject(new ApiError(409, 'Already finished')),
        card: async (id) => card(id, other),
      });
      expect(await syncDrafts(store, api)).toMatchObject({ sent: 0, failed: 1 });
      expect(store.get(1)?.finish).toEqual(finish);
    }
  });

  it('keeps a finish saved while its start was being sent, and sends it on the next run', async () => {
    const store = fakeStore([draft(1, { start })]);
    const api = fakeApi({
      start: vi.fn(async (bookingId: number) => {
        // The operator taps Finish while the start is still on its way.
        store.save({ ...draft(1, { start, finish }), revision: 2 });
        return card(bookingId * 10);
      }),
    });
    expect(await syncDrafts(store, api)).toMatchObject({ sent: 1 });
    expect(store.get(1)).toMatchObject({ cardId: 10, start: undefined, finish, revision: 2 });
    expect(api.finish).not.toHaveBeenCalled();

    await syncDrafts(store, api);
    expect(api.start).toHaveBeenCalledTimes(1);
    expect(api.finish).toHaveBeenCalledWith(10, finish);
    expect(store.left()).toEqual([]);
  });

  it('keeps a finish that was changed while the old one was being sent', async () => {
    const newer: FinishDraft = { ...finish, areaCoveredAcres: '6.0' };
    const store = fakeStore([draft(1, { cardId: 77, finish })]);
    const api = fakeApi({
      finish: vi.fn(async (id: number) => {
        store.save({ ...draft(1, { cardId: 77, finish: newer }), revision: 2 });
        return card(id);
      }),
    });
    await syncDrafts(store, api);
    expect(store.get(1)).toMatchObject({ cardId: 77, finish: newer });
  });

  it('does not mark a draft refused when it changed while it was being sent', async () => {
    const store = fakeStore([draft(1, { start })]);
    const api = fakeApi({
      start: async () => {
        store.save({ ...draft(1, { start, finish }), revision: 2 });
        throw new ApiError(409, 'This job already has a job card');
      },
    });
    expect(await syncDrafts(store, api)).toMatchObject({ failed: 1 });
    expect(store.get(1)?.failed).toBeUndefined();
  });

  it('counts "1204.5" and "1204.50" as the same reading', async () => {
    const store = fakeStore([
      draft(1, { start, finish: { ...finish, hourMeterEnd: '1204.5', areaCoveredAcres: '5.5' } }),
    ]);
    const api = fakeApi({ finish: async () => Promise.reject(new ApiError(409, 'Already finished')) });
    expect(await syncDrafts(store, api)).toMatchObject({ sent: 1, failed: 0 });
  });

  it('sends a finish whose first answer was lost again, and counts it as sent', async () => {
    // A server that saves the first finish it gets and then drops the connection before answering.
    let saved: FinishDraft | undefined;
    const api = fakeApi({
      finish: async (_id, sent) => {
        if (saved) throw new ApiError(409, 'Already finished');
        saved = sent;
        throw new TypeError('Failed to fetch');
      },
      card: async (id) =>
        card(id, {
          hourMeterEnd: saved?.hourMeterEnd ?? null,
          areaCoveredAcres: saved?.areaCoveredAcres ?? null,
          downtimeMinutes: saved?.downtimeMinutes ?? 0,
          downtimeReason: saved?.downtimeReason ?? null,
          endedAt: saved?.endedAt ?? null,
        }),
    });
    // The screen builds one payload per tap, so the draft holds exactly what the first request carried.
    const store = fakeStore([draft(1, { cardId: 77, finish })]);
    await api.finish(77, finish).catch(() => undefined);
    expect(await syncDrafts(store, api)).toMatchObject({ sent: 1, failed: 0 });
    expect(store.left()).toEqual([]);
  });

  it('ignores a reason left on a finish with no stuck time, as the API does', async () => {
    const store = fakeStore([draft(1, { cardId: 77, finish: { ...finish, downtimeReason: 'old text' } })]);
    const api = fakeApi({ finish: async () => Promise.reject(new ApiError(409, 'Already finished')) });
    expect(await syncDrafts(store, api)).toMatchObject({ sent: 1, failed: 0 });
  });
});

describe('syncDrafts when the person changes', () => {
  it('stops before sending the next draft once someone else signs in, and leaves the drafts as they were', async () => {
    const store = fakeStore([
      draft(1, { start }),
      { ...draft(2, { start }), savedAt: '2026-12-19T10:01:00.000Z' },
    ]);
    const api = fakeApi({
      start: vi.fn(async (bookingId: number) => {
        // The first start is answered after operator A signed out and operator B signed in.
        store.signOut();
        return card(bookingId * 10);
      }),
    });

    const result = await syncDrafts(store, api);

    expect(api.start).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ sent: 0, interrupted: true });
    // The late answer changed nothing: A's drafts stay A's, untouched.
    expect(store.left()).toEqual([1, 2]);
  });
  it('never finishes a combined draft under a different session after the start returns', async () => {
    const store = fakeStore([draft(1, { start, finish })]);
    const api = fakeApi({
      start: vi.fn(async () => {
        store.signOut();
        return card(10);
      }),
    });

    expect(await syncDrafts(store, api)).toEqual({ sent: 0, failed: 0, interrupted: true });
    expect(api.finish).not.toHaveBeenCalled();
    expect(store.left()).toEqual([1]);
  });

  it('does not fetch the old card after a refused finish if the session changed', async () => {
    const store = fakeStore([draft(1, { cardId: 10, finish })]);
    const api = fakeApi({
      finish: vi.fn(async () => {
        store.signOut();
        throw new ApiError(409, 'Already finished');
      }),
    });

    expect(await syncDrafts(store, api)).toEqual({ sent: 0, failed: 0, interrupted: true });
    expect(api.card).not.toHaveBeenCalled();
    expect(store.left()).toEqual([1]);
  });
});
