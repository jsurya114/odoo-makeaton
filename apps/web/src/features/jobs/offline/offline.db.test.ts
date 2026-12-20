import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { remove, put } = vi.hoisted(() => ({
  remove: vi.fn(async (_name: string) => {}),
  put: vi.fn(async (_value: unknown) => {}),
}));

vi.mock('dexie', () => ({
  default: class {
    static delete = remove;
    drafts = { get: async () => undefined, put };
    version() {
      return {
        stores: () => {
          this.drafts = { get: async () => undefined, put };
        },
      };
    }
    close() {}
    async transaction(_mode: string, _table: unknown, work: () => Promise<void>) {
      await work();
    }
  },
}));

import {
  clearOfflineData,
  draftStore,
  offlineSession,
  offlineUserId,
  openOfflineData,
  suspendOfflineData,
} from './offline.db';

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  remove.mockClear();
  put.mockClear();
});

afterEach(async () => {
  await clearOfflineData();
  vi.unstubAllGlobals();
});

describe('offline session isolation', () => {
  it('rejects a late form save after another operator signs in', async () => {
    await openOfflineData(1);
    const a = offlineSession();
    await openOfflineData(2);
    expect(await draftStore.save(a, 42, {})).toBe(false);
    expect(put).not.toHaveBeenCalled();
    expect(await draftStore.save(offlineSession(), 43, {})).toBe(true);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('rejects work from a previous session even if the same operator signs back in', async () => {
    await openOfflineData(1);
    const a = offlineSession();
    suspendOfflineData();
    await openOfflineData(1);
    expect(await draftStore.save(a, 42, {})).toBe(false);
    expect(put).not.toHaveBeenCalled();
  });

  it('does not reactivate a session when its delayed database open is cancelled', async () => {
    let finish!: () => void;
    remove.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const controller = new AbortController();
    const pending = openOfflineData(1, controller.signal);
    await Promise.resolve();
    controller.abort();
    const next = openOfflineData(2);
    finish();
    await Promise.all([pending, next]);
    expect(offlineUserId()).toBe(2);
  });
});
