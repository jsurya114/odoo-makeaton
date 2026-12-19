// Proves the partner rules without a database: sign-up hashes the password, an implement has no meter, a listing
// is reviewed once, and a payout never exceeds what the partner is owed.

import { describe, expect, it, vi } from 'vitest';
import type { EquipmentItem, MachineTypeItem } from '@dharti/shared';
import type { PartnersStore } from './partners.queries.ts';
import { createPartnersService } from './partners.service.ts';

const types: Record<number, MachineTypeItem> = {
  1: { id: 1, code: 'tractor', name: 'Tractor', hasEngine: true, serviceIntervalHours: 250 },
  2: { id: 2, code: 'rotavator', name: 'Rotavator', hasEngine: false, serviceIntervalHours: null },
};
const listing = { id: 7, status: 'pending', machineCodes: [] } as unknown as EquipmentItem;
const wallet = { earned: '1000.00', paidOut: '0.00', balance: '1000.00' };

function build(overrides: Partial<PartnersStore> = {}) {
  const store = {
    createPartner: vi.fn(async () => 50),
    createEquipment: vi.fn(async () => 7),
    findEquipment: vi.fn(async () => listing),
    approve: vi.fn(async () => ({ outcome: 'done' }) as const),
    reject: vi.fn(async () => ({ outcome: 'done' }) as const),
    wallet: vi.fn(async () => wallet),
    recordPayout: vi.fn(async () => ({ outcome: 'done', id: 1 }) as const),
    ...overrides,
  } as unknown as PartnersStore;
  const notify = vi.fn(async () => undefined);
  const service = createPartnersService({
    store,
    notify,
    hashSecret: async (secret) => `hashed:${secret}`,
    findMachineType: async (id) => types[id],
  });
  return { service, store, notify };
}

const rotavator = { machineTypeId: 2, makeModel: 'Shaktiman', quantity: 1, condition: 'good' as const };

describe('signUp', () => {
  it('stores only the hash and returns a partner to sign in', async () => {
    const { service, store } = build();
    const user = await service.signUp({ fullName: 'Mahesh', phone: '9000000099', password: 'long-enough' });
    expect(user).toEqual({ id: 50, fullName: 'Mahesh', role: 'partner' });
    expect(store.createPartner).toHaveBeenCalledWith(
      expect.objectContaining({ passwordHash: 'hashed:long-enough', villageId: null, upiId: null }),
    );
  });
});

describe('addEquipment', () => {
  it('refuses a meter reading on an implement', async () => {
    const { service, store } = build();
    await expect(service.addEquipment(4, { ...rotavator, engineHours: '10' })).rejects.toMatchObject({
      status: 400,
      code: 'NO_ENGINE',
    });
    expect(store.createEquipment).not.toHaveBeenCalled();
  });

  it('refuses a machine type that does not exist', async () => {
    const { service } = build();
    await expect(service.addEquipment(4, { ...rotavator, machineTypeId: 99 })).rejects.toMatchObject({
      code: 'BAD_MACHINE_TYPE',
    });
  });

  it('saves the listing for the partner and tells open screens', async () => {
    const { service, store, notify } = build();
    expect(await service.addEquipment(4, rotavator)).toBe(listing);
    expect(store.createEquipment).toHaveBeenCalledWith(4, rotavator);
    expect(notify).toHaveBeenCalled();
  });
});

describe('approve and reject', () => {
  it('answers 404 for an unknown listing and 409 for one already reviewed', async () => {
    await expect(
      build({ approve: vi.fn(async () => ({ outcome: 'not_found' }) as const) }).service.approve(7, 2, 70),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      build({ reject: vi.fn(async () => ({ outcome: 'reviewed' }) as const) }).service.reject(
        7,
        2,
        'Too old',
      ),
    ).rejects.toMatchObject({ status: 409, code: 'ALREADY_REVIEWED' });
  });

  it('tells the machine screens that new machines joined the fleet', async () => {
    const { service, notify } = build();
    await service.approve(7, 2, 70);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ name: 'machine.changed' }));
  });
});

describe('recordPayout', () => {
  it('refuses to pay more than the partner is owed, naming the balance', async () => {
    const { service } = build({
      recordPayout: vi.fn(async () => ({ outcome: 'over_balance', balance: '1000.00' }) as const),
    });
    const payout = { amount: '1500', paidOn: '2026-12-01', method: 'cash' as const };
    await expect(service.recordPayout(4, payout, 1)).rejects.toMatchObject({
      status: 409,
      code: 'OVER_BALANCE',
      message: expect.stringContaining('1,000'),
    });
  });

  it('returns the wallet after the payout', async () => {
    const { service } = build();
    expect(await service.recordPayout(4, { amount: '500', paidOn: '2026-12-01', method: 'cash' }, 1)).toEqual(
      wallet,
    );
  });
});
