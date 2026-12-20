// Proves the saved day belongs to one person: a late answer for operator A is never kept or shown once operator B
// has signed in, and B reading their day without signal never sees A's farmers.
import { describe, expect, it } from 'vitest';
import type { OperatorJob, PageResult } from '@dharti/shared';
import { ApiError } from '../../../lib/api-client';
import { loadDay, type DayDeps } from './day-loader';
import type { DaySnapshot } from './offline.db';

const DAY = '2026-12-19';
const request = { date: DAY, page: 1, pageSize: 100, keepDay: true };
const job = (bookingId: number, farmerName: string) =>
  ({
    bookingId,
    farmerName,
    farmerPhone: '9811000000',
    jobCardId: null,
    hourMeterStart: null,
  }) as OperatorJob;
const page = (items: OperatorJob[]): PageResult<OperatorJob> => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 100,
  pages: 1,
});

/** A phone: each person's saved days kept apart, and whoever is signed in. */
function phone(signedIn: number | null) {
  const days = new Map<number, Map<string, DaySnapshot>>();
  let current = signedIn;
  const deps = (fetchPage: () => Promise<PageResult<OperatorJob>>): DayDeps => ({
    currentUser: () => current,
    fetchPage,
    save: async (userId, snapshot) => {
      // The real store also refuses a write for someone no longer signed in; this fake keeps it to prove the
      // loader does not even ask.
      if (!days.has(userId)) days.set(userId, new Map());
      days.get(userId)!.set(snapshot.date, snapshot);
    },
    read: async (userId, date) => days.get(userId)?.get(date),
  });
  return {
    deps,
    switchTo: (userId: number | null) => {
      current = userId;
    },
    saved: (userId: number) => days.get(userId)?.get(DAY),
  };
}

const noSignal = () => Promise.reject(new TypeError('Failed to fetch'));

describe('loadDay', () => {
  it('keeps the day for the person who asked and reads it back without signal', async () => {
    const device = phone(1);
    await loadDay(
      request,
      device.deps(async () => page([job(26, 'Ramesh')])),
    );
    await Promise.resolve();
    const offline = await loadDay(request, device.deps(noSignal));
    expect(offline.items.map((item) => item.farmerName)).toEqual(['Ramesh']);
  });

  it('drops a late answer for A that arrives after B signed in, and B never reads A’s day', async () => {
    const device = phone(1);
    let answer!: (value: PageResult<OperatorJob>) => void;
    const pending = loadDay(
      request,
      device.deps(() => new Promise((resolve) => (answer = resolve))),
    );

    device.switchTo(2); // A signs out, B signs in, while A's request is still on its way.
    answer(page([job(26, 'Ramesh')]));
    await expect(pending).rejects.toThrow('Session changed');
    await Promise.resolve();

    expect(device.saved(1)).toBeUndefined();
    expect(device.saved(2)).toBeUndefined();
    await expect(loadDay(request, device.deps(noSignal))).rejects.toThrow('Failed to fetch');
  });

  it('does not answer A’s failed request from B’s saved day', async () => {
    const device = phone(2);
    await loadDay(
      request,
      device.deps(async () => page([job(27, 'Suresh')])),
    );
    device.switchTo(1);
    let fail!: (error: unknown) => void;
    const pending = loadDay(
      request,
      device.deps(() => new Promise((_, reject) => (fail = reject))),
    );
    device.switchTo(2);
    fail(new TypeError('Failed to fetch'));
    await expect(pending).rejects.toThrow('Failed to fetch');
  });

  it('shows an answer from the server as it is, even an error', async () => {
    const device = phone(1);
    const refused = () => Promise.reject(new ApiError(403, 'Forbidden'));
    await expect(loadDay(request, device.deps(refused))).rejects.toBeInstanceOf(ApiError);
  });

  it('keeps nothing when no one is signed in', async () => {
    const device = phone(null);
    await loadDay(
      request,
      device.deps(async () => page([job(26, 'Ramesh')])),
    );
    await Promise.resolve();
    expect(device.saved(1)).toBeUndefined();
  });
});
