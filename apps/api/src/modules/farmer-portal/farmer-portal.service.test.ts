// Proves the portal rules without a database: a known number cannot be claimed, the farmer always comes from the
// login, and a booking joins the queue for that farmer only.

import { describe, expect, it, vi } from 'vitest';
import type { PortalBooking } from '@dharti/shared';
import { MAX_WAITING_BOOKINGS } from '@dharti/shared';
import type { FarmerPortalStore } from './farmer-portal.queries.ts';
import { createFarmerPortalService, type FarmerPortalDeps } from './farmer-portal.service.ts';

const LOGIN = 50;
const FARMER = 7;
const signup = {
  fullName: 'Asha Patel',
  phone: '9811111111',
  villageId: 4,
  preferredLanguage: 'hi' as const,
};
const wanted = { fieldId: 1, serviceId: 1, preferredDate: '2026-12-21', estimatedQuantity: 3 };

function build(store: Partial<FarmerPortalStore> = {}, deps: Partial<FarmerPortalDeps> = {}) {
  const full = {
    findFarmerId: vi.fn(async (userId: number) => (userId === LOGIN ? FARMER : undefined)),
    findLogin: vi.fn(async () => undefined),
    signUp: vi.fn(async () => FARMER),
    grantAccess: vi.fn(async () => true),
    listBookings: vi.fn(async () => []),
    countBookings: vi.fn(async () => 0),
    findBooking: vi.fn(async (_farmerId: number, id: number) => ({ id }) as PortalBooking),
    ...store,
  };
  const farmers = {
    findIdByPhone: vi.fn(async () => undefined as number | undefined),
    profile: vi.fn(async (id: number) => ({ id }) as never),
    listFields: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20, pages: 0 })),
    addField: vi.fn(async () => ({ id: 1 }) as never),
  };
  const createBooking = vi.fn(async () => ({ id: 9 }));
  const notify = vi.fn(async () => {});
  const service = createFarmerPortalService({
    store: full,
    farmers,
    createBooking,
    hashSecret: async (secret) => `hash:${secret.length}`,
    notify,
    now: () => new Date('2026-12-20T10:00:00.000Z'),
    ...deps,
  });
  return { service, store: full, farmers, createBooking, notify };
}

describe('sign up', () => {
  it('saves the request with a secret nobody knows, and tells the office', async () => {
    const { service, store, notify } = build();
    expect(await service.signUp(signup)).toBeUndefined();
    expect(store.signUp).toHaveBeenCalledWith(signup, 'hash:36');
    expect(notify).toHaveBeenCalledWith({ name: 'farmer.changed', data: { id: FARMER } });
  });

  it('never gives away a number that already has a khata', async () => {
    const known = build();
    known.farmers.findIdByPhone.mockResolvedValue(3);
    await expect(known.service.signUp(signup)).rejects.toMatchObject({ status: 409, code: 'KNOWN_FARMER' });
    expect(known.store.signUp).not.toHaveBeenCalled();
  });
});

describe('office access', () => {
  it.each([
    [undefined, { status: 'none', since: null }],
    [
      { isGranted: false, createdAt: 'then' },
      { status: 'waiting', since: null },
    ],
    [
      { isGranted: true, createdAt: 'then' },
      { status: 'active', since: 'then' },
    ],
  ])('tells the office where a login stands: %o', async (login, expected) => {
    expect(await build({ findLogin: async () => login }).service.access(FARMER)).toEqual(expected);
  });

  it('answers 404 for a farmer who does not exist', async () => {
    const { service } = build({ grantAccess: async () => false });
    await expect(service.giveAccess(99, '246810', 2)).rejects.toMatchObject({ status: 404 });
  });
});

describe('a farmer’s own records', () => {
  it('always reads the farmer of the login', async () => {
    const { service, farmers, store } = build();
    await service.profile(LOGIN);
    await service.listFields(LOGIN, { page: 1, pageSize: 20 });
    await service.listBookings(LOGIN, { page: 1, pageSize: 20 });
    expect(farmers.profile).toHaveBeenCalledWith(FARMER);
    expect(farmers.listFields).toHaveBeenCalledWith(FARMER, { page: 1, pageSize: 20 });
    expect(store.listBookings).toHaveBeenCalledWith(FARMER, { page: 1, pageSize: 20 });
  });

  it('refuses a login that is not linked to a farmer', async () => {
    await expect(build().service.profile(51)).rejects.toMatchObject({ status: 403, code: 'NO_FARMER' });
  });

  it('says not found for another farmer’s booking', async () => {
    const { service } = build({ findBooking: async () => undefined });
    await expect(service.getBooking(LOGIN, 1)).rejects.toMatchObject({ status: 404 });
  });
});

describe('book', () => {
  it('books for the farmer of the login, without a slot, and tells open screens', async () => {
    const { service, createBooking, notify } = build();
    await service.book(LOGIN, wanted);
    expect(createBooking).toHaveBeenCalledWith(
      { ...wanted, farmerId: FARMER },
      { id: LOGIN },
      { maxWaiting: MAX_WAITING_BOOKINGS },
    );
    expect(notify).toHaveBeenCalledWith({ name: 'queue.changed', data: { bookingId: 9 } });
  });

  it('refuses a day that has passed in India, and accepts today', async () => {
    const { service } = build();
    await expect(service.book(LOGIN, { ...wanted, preferredDate: '2026-12-19' })).rejects.toMatchObject({
      status: 400,
      fields: { preferredDate: expect.any(String) },
    });
    await expect(service.book(LOGIN, { ...wanted, preferredDate: '2026-12-20' })).resolves.toBeDefined();
  });
});
