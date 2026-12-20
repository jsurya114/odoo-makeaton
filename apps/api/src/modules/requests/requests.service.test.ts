// Proves the request rules without a database: a missed call keeps the time it came in, a time that cannot be
// true is refused, a repeat caller joins the open request, and a call back identifies or creates the farmer.

import { describe, expect, it, vi } from 'vitest';
import type { RequestItem } from '@dharti/shared';
import type { RequestsStore } from './requests.queries.ts';
import { REQUEST_CHANGED, createRequestsService, type FarmerDirectory } from './requests.service.ts';

const NOW = new Date('2026-12-19T10:00:00.000Z');

function item(overrides: Partial<RequestItem> = {}): RequestItem {
  return {
    id: 1,
    channel: 'missed_call',
    callerPhone: '9811111111',
    farmerId: null,
    farmerName: null,
    serviceName: null,
    note: null,
    receivedAt: NOW.toISOString(),
    status: 'new',
    handledAt: null,
    ...overrides,
  };
}

function fakeStore(overrides: Partial<RequestsStore> = {}) {
  const logged: Parameters<RequestsStore['logOrMerge']>[0][] = [];
  let current = item();
  const store: RequestsStore = {
    logOrMerge: async (contact) => {
      logged.push(contact);
      return { id: 1, merged: logged.length > 1 };
    },
    find: async (id) => (id === current.id ? current : id === 2 ? item({ id }) : undefined),
    list: async () => [],
    count: async () => 0,
    markCalledBack: async (_id, _userId, farmerId) => {
      current = item({ status: 'called_back', farmerId });
      return true;
    },
    findHarvestBooking: async () => undefined,
    logFollowUp: async () => ({ id: 2, created: true }),
    ...overrides,
  };
  return { store, logged };
}

function fakeFarmers(known = false): FarmerDirectory & { created: ReturnType<typeof vi.fn> } {
  const created = vi.fn(async () => ({ id: 77 }) as never);
  return { findIdByPhone: async () => (known ? 42 : undefined), create: created, created };
}

const build = (
  store: RequestsStore,
  farmers: FarmerDirectory = fakeFarmers(),
  notify = async () => {},
  queue = async () => ({ id: 3, created: true }),
) => createRequestsService(store, farmers, { queue }, notify, () => NOW);

describe('logMissedCall', () => {
  it('keeps the time the call came in, not the time it was typed', async () => {
    const { store, logged } = fakeStore();
    await build(store).logMissedCall({ phone: '9811111111', calledAt: '2026-12-19T06:30:00+05:30' });
    expect(logged[0]).toMatchObject({
      channel: 'missed_call',
      callerPhone: '9811111111',
      receivedAt: new Date('2026-12-19T01:00:00.000Z'),
    });
  });

  it('means now when no time is given', async () => {
    const { store, logged } = fakeStore();
    await build(store).logMissedCall({ phone: '9811111111' });
    expect(logged[0]?.receivedAt).toEqual(NOW);
  });

  it('allows a phone clock that is a few minutes ahead', async () => {
    await expect(
      build(fakeStore().store).logMissedCall({ phone: '9811111111', calledAt: '2026-12-19T10:04:00.000Z' }),
    ).resolves.toBeDefined();
  });

  it('refuses a call time in the future, naming the field', async () => {
    await expect(
      build(fakeStore().store).logMissedCall({ phone: '9811111111', calledAt: '2026-12-19T10:06:00.000Z' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'BAD_CALL_TIME',
      fields: { calledAt: 'The call time is in the future' },
    });
  });

  it('refuses a call time more than a week old', async () => {
    await expect(
      build(fakeStore().store).logMissedCall({ phone: '9811111111', calledAt: '2026-12-11T10:00:00.000Z' }),
    ).rejects.toMatchObject({ status: 400, code: 'BAD_CALL_TIME' });
  });

  it('says whether the call joined an open request', async () => {
    const service = build(fakeStore().store);
    const first = await service.logMissedCall({ phone: '9811111111' });
    const second = await service.logMissedCall({ phone: '9811111111' });
    expect([first.merged, second.merged]).toEqual([false, true]);
  });

  it('announces the change', async () => {
    const notify = vi.fn(async () => {});
    await build(fakeStore().store, fakeFarmers(), notify).logMissedCall({ phone: '9811111111' });
    expect(notify).toHaveBeenCalledWith({ name: REQUEST_CHANGED, data: { id: 1 } });
  });

  it('still returns the saved request when the announcement is lost', async () => {
    const lost = async () => {
      throw new Error('connection lost');
    };
    expect(
      (await build(fakeStore().store, fakeFarmers(), lost).logMissedCall({ phone: '9811111111' })).request.id,
    ).toBe(1);
  });
});

describe('log', () => {
  it('passes the channel, service and note to the store', async () => {
    const { store, logged } = fakeStore();
    await build(store).log({
      channel: 'walk_in',
      callerPhone: '9811111111',
      rentalServiceId: 2,
      note: 'Wants a seed drill',
    });
    expect(logged[0]).toMatchObject({
      channel: 'walk_in',
      rentalServiceId: 2,
      note: 'Wants a seed drill',
      receivedAt: NOW,
    });
  });
});

describe('callBack', () => {
  it('uses the farmer who owns the number and creates nobody', async () => {
    const farmers = fakeFarmers(true);
    const markCalledBack = vi.fn(async () => true);
    await build(fakeStore({ markCalledBack }).store, farmers).callBack(1, 5, {});
    expect(markCalledBack).toHaveBeenCalledWith(1, 5, 42);
    expect(farmers.created).not.toHaveBeenCalled();
  });

  it('creates the farmer from the caller’s number, name and village when the number is new', async () => {
    const farmers = fakeFarmers();
    const markCalledBack = vi.fn(async () => true);
    await build(fakeStore({ markCalledBack }).store, farmers).callBack(1, 5, {
      fullName: 'Ramesh Patel',
      villageId: 4,
    });
    expect(farmers.created).toHaveBeenCalledWith({
      fullName: 'Ramesh Patel',
      phone: '9811111111',
      villageId: 4,
      preferredLanguage: 'hi',
    });
    expect(markCalledBack).toHaveBeenCalledWith(1, 5, 77);
  });

  it('asks for a name and village when the number is new and none was given', async () => {
    const farmers = fakeFarmers();
    await expect(build(fakeStore().store, farmers).callBack(1, 5, {})).rejects.toMatchObject({
      status: 400,
      code: 'FARMER_NEEDED',
    });
    expect(farmers.created).not.toHaveBeenCalled();
  });

  it('answers 404 for a request that does not exist', async () => {
    await expect(build(fakeStore().store).callBack(9, 5, {})).rejects.toMatchObject({ status: 404 });
  });

  it('answers 409 for a request that was already handled', async () => {
    const store = fakeStore({ find: async () => item({ status: 'called_back' }) }).store;
    await expect(build(store).callBack(1, 5, {})).rejects.toMatchObject({
      status: 409,
      code: 'REQUEST_HANDLED',
    });
  });

  it('answers 409 when someone else handled it first', async () => {
    const store = fakeStore({ markCalledBack: async () => false }).store;
    await expect(build(store, fakeFarmers(true)).callBack(1, 5, {})).rejects.toMatchObject({
      status: 409,
      code: 'REQUEST_HANDLED',
    });
  });
});

describe('list', () => {
  it('describes the page with its total and number of pages', async () => {
    const store = fakeStore({ count: async () => 45 }).store;
    expect(await build(store).list({ page: 2, pageSize: 20, status: 'new' })).toEqual({
      items: [],
      total: 45,
      page: 2,
      pageSize: 20,
      pages: 3,
    });
  });
});

describe('offerStrawReaper', () => {
  const harvest = {
    farmerId: 42,
    fullName: 'Ramesh Patel',
    phone: '9811111111',
    language: 'hi' as const,
    isHarvest: true,
    isFinished: true,
    strawReaperServiceId: 8,
  };

  it('creates a linked request and queues one deduplicated offer', async () => {
    const logFollowUp = vi.fn(async () => ({ id: 2, created: true }));
    const queue = vi.fn(async () => ({ id: 3, created: true }));
    const { store } = fakeStore({ findHarvestBooking: async () => harvest, logFollowUp });

    const result = await build(store, fakeFarmers(), async () => {}, queue).offerStrawReaper(71);

    expect(result).toMatchObject({ created: true, request: { id: 2 } });
    expect(logFollowUp).toHaveBeenCalledWith({
      parentBookingId: 71,
      farmerId: 42,
      callerPhone: '9811111111',
      rentalServiceId: 8,
      receivedAt: NOW,
    });
    expect(queue).toHaveBeenCalledWith({
      toPhone: '9811111111',
      templateCode: 'straw_reaper_offer',
      language: 'hi',
      params: { farmer_name: 'Ramesh Patel' },
      dedupeKey: 'straw-reaper-offer:booking:71',
    });
  });

  it('returns an existing offer without announcing another request', async () => {
    const notify = vi.fn(async () => {});
    const logFollowUp = vi.fn(async () => ({ id: 2, created: false }));
    const { store } = fakeStore({ findHarvestBooking: async () => harvest, logFollowUp });

    const result = await build(store, fakeFarmers(), notify).offerStrawReaper(71);

    expect(result.created).toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });

  it('rejects non-harvest and unfinished bookings', async () => {
    const nonHarvest = fakeStore({
      findHarvestBooking: async () => ({ ...harvest, isHarvest: false }),
    }).store;
    await expect(build(nonHarvest).offerStrawReaper(71)).rejects.toMatchObject({ code: 'NOT_A_HARVEST' });

    const unfinished = fakeStore({
      findHarvestBooking: async () => ({ ...harvest, isFinished: false }),
    }).store;
    await expect(build(unfinished).offerStrawReaper(71)).rejects.toMatchObject({
      code: 'HARVEST_NOT_FINISHED',
    });
  });

  it('refuses clearly when no straw reaper service is set up', async () => {
    const logFollowUp = vi.fn(async () => ({ id: 2, created: true }));
    const { store } = fakeStore({
      findHarvestBooking: async () => ({ ...harvest, strawReaperServiceId: null }),
      logFollowUp,
    });
    await expect(build(store).offerStrawReaper(71)).rejects.toMatchObject({
      status: 409,
      code: 'NO_STRAW_REAPER',
    });
    expect(logFollowUp).not.toHaveBeenCalled();
  });
});
