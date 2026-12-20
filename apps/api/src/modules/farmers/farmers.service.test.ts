// Proves the farmer rules without a database: bigha becomes acres by the district's factor, the original
// entry is kept, impossible sizes and unknown records are refused, and a lost announcement never undoes a save.

import { describe, expect, it, vi } from 'vitest';
import type { FieldItem } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { FarmersStore, NewField } from './farmers.queries.ts';
import { FARMER_CHANGED, createFarmersService } from './farmers.service.ts';

const ramesh = {
  id: 7,
  fullName: 'Ramesh Patel',
  phone: '9811111111',
  villageId: 4,
  villageName: 'Rampura',
  villageNameHi: null,
  preferredLanguage: 'hi' as const,
  groupName: null,
  createdAt: '2026-12-19T00:00:00.000Z',
};

function fakeStore(overrides: Partial<FarmersStore> = {}): FarmersStore {
  const saved: NewField[] = [];
  return {
    listFarmers: async () => [],
    countFarmers: async () => 0,
    findFarmer: async (id) => (id === ramesh.id ? ramesh : undefined),
    findFarmerIdByPhone: async (phone) => (phone === ramesh.phone ? ramesh.id : undefined),
    countFields: async () => 2,
    findKhata: async () => ({
      totalBilled: '3500.00',
      totalPaid: '1500.00',
      balanceDue: '2000.00',
      oldestDueOn: '2026-12-31',
    }),
    countBookings: async () => 2,
    recentBookings: async () => [],
    openTools: async () => [],
    insertFarmer: async () => ({ id: ramesh.id }),
    updateFarmer: async (id) => id === ramesh.id,
    listFields: async () => [],
    listVillages: async () => [],
    countVillages: async () => 0,
    findAcresPerBigha: async (villageId) => (villageId === 4 ? '0.2500' : undefined),
    insertField: async (_farmerId, field): Promise<FieldItem> => {
      saved.push(field);
      return { id: 1, ...field };
    },
    ...overrides,
  };
}

/** What every booking in a profile also carries: its slot, queue priority, crop and size. */
const DETAILS = { slot: null, priority: 0, crop: null, estimatedQuantity: '3.00' };

const field = { villageId: 4, label: 'Near the canal', enteredArea: '12', enteredUnit: 'bigha' as const };

describe('addField', () => {
  it('saves 12 bigha as 3.00 acres and keeps what the farmer said', async () => {
    const service = createFarmersService(fakeStore(), async () => {});
    expect(await service.addField(ramesh.id, field)).toMatchObject({
      areaAcres: '3.00',
      enteredArea: '12',
      enteredUnit: 'bigha',
    });
  });

  it('uses the factor of the field’s own district', async () => {
    const store = fakeStore({ findAcresPerBigha: async () => '0.6200' });
    const service = createFarmersService(store, async () => {});
    expect((await service.addField(ramesh.id, field)).areaAcres).toBe('7.44');
  });

  it('keeps acres as entered', async () => {
    const service = createFarmersService(fakeStore(), async () => {});
    expect(
      (await service.addField(ramesh.id, { ...field, enteredArea: '2.5', enteredUnit: 'acre' })).areaAcres,
    ).toBe('2.50');
  });

  it('refuses a field over 500 acres after converting bigha', async () => {
    const service = createFarmersService(fakeStore(), async () => {});
    await expect(service.addField(ramesh.id, { ...field, enteredArea: '2100' })).rejects.toMatchObject({
      status: 400,
      fields: { enteredArea: 'A field can be at most 500 acres' },
    });
  });

  it('refuses a field smaller than 0.01 acre', async () => {
    const service = createFarmersService(fakeStore(), async () => {});
    await expect(service.addField(ramesh.id, { ...field, enteredArea: '0.01' })).rejects.toMatchObject({
      status: 400,
      code: 'BAD_AREA',
    });
  });

  it('refuses a village that does not exist, naming the field', async () => {
    const service = createFarmersService(fakeStore(), async () => {});
    await expect(service.addField(ramesh.id, { ...field, villageId: 99 })).rejects.toMatchObject({
      status: 400,
      fields: { villageId: expect.any(String) },
    });
  });

  it('answers 404 for a farmer that does not exist, before touching any other table', async () => {
    const insertField = vi.fn();
    const service = createFarmersService(fakeStore({ insertField }), async () => {});
    await expect(service.addField(99, field)).rejects.toMatchObject({ status: 404 });
    expect(insertField).not.toHaveBeenCalled();
  });

  it('announces the change after saving', async () => {
    const notify = vi.fn(async () => {});
    await createFarmersService(fakeStore(), notify).addField(ramesh.id, field);
    expect(notify).toHaveBeenCalledWith({ name: FARMER_CHANGED, data: { id: ramesh.id } });
  });

  it('still returns the saved field when the announcement fails', async () => {
    const service = createFarmersService(fakeStore(), async () => {
      throw new Error('connection lost');
    });
    expect((await service.addField(ramesh.id, field)).areaAcres).toBe('3.00');
  });
});

describe('profile', () => {
  it('puts the farmer, khata, bookings and tools together', async () => {
    const profile = await createFarmersService(fakeStore(), async () => {}).profile(ramesh.id);
    expect(profile).toMatchObject({
      fullName: 'Ramesh Patel',
      fieldCount: 2,
      khata: { balanceDue: '2000.00' },
      bookings: { total: 2, recent: [] },
      toolsOut: [],
    });
  });

  it('keeps a take-home tool booking, which has no field, beside a field booking', async () => {
    const recent = [
      {
        id: 2,
        serviceName: 'Sprayer (take-home)',
        preferredDate: '2026-12-20',
        status: 'requested',
        fieldLabel: null,
        ...DETAILS,
      },
      {
        id: 1,
        serviceName: 'Tractor + Rotavator',
        preferredDate: '2026-12-19',
        status: 'scheduled',
        fieldLabel: 'Near the canal',
        ...DETAILS,
      },
    ];
    const store = fakeStore({ recentBookings: async () => recent });
    const profile = await createFarmersService(store, async () => {}).profile(ramesh.id);
    expect(profile.bookings.recent.map((booking) => booking.fieldLabel)).toEqual([null, 'Near the canal']);
  });

  it('answers 404 for an unknown farmer', async () => {
    await expect(createFarmersService(fakeStore(), async () => {}).profile(99)).rejects.toBeInstanceOf(
      HttpError,
    );
  });
});

describe('findIdByPhone', () => {
  it('finds the farmer who owns a number, and nobody for another', async () => {
    const service = createFarmersService(fakeStore(), async () => {});
    expect(await service.findIdByPhone('9811111111')).toBe(ramesh.id);
    expect(await service.findIdByPhone('9822222222')).toBeUndefined();
  });
});

describe('list', () => {
  it('describes the page with the total and the number of pages', async () => {
    const store = fakeStore({ listFarmers: async () => [], countFarmers: async () => 45 });
    const page = await createFarmersService(store, async () => {}).list({
      page: 2,
      pageSize: 20,
      sort: 'name',
    });
    expect(page).toEqual({ items: [], total: 45, page: 2, pageSize: 20, pages: 3 });
  });
});

describe('create', () => {
  it('returns the new farmer’s profile and announces it', async () => {
    const notify = vi.fn(async () => {});
    const created = await createFarmersService(fakeStore(), notify).create({
      fullName: 'Ramesh Patel',
      phone: '9811111111',
      villageId: 4,
      preferredLanguage: 'hi',
    });
    expect(created.id).toBe(ramesh.id);
    expect(notify).toHaveBeenCalledOnce();
  });
});

describe('listVillages', () => {
  it('describes the page with the total, searching by the text given', async () => {
    const store = fakeStore({
      listVillages: vi.fn(async () => [{ id: 4, name: 'Rampura', nameHi: null, districtName: 'Indore' }]),
      countVillages: vi.fn(async () => 45),
    });
    const page = await createFarmersService(store, async () => {}).listVillages({
      q: 'ram',
      page: 1,
      pageSize: 20,
    });
    expect(page).toMatchObject({ total: 45, pages: 3, items: [{ name: 'Rampura' }] });
    expect(store.countVillages).toHaveBeenCalledWith('ram');
  });
});

describe('update', () => {
  it('saves the change, names the office user, announces it and returns the profile', async () => {
    const updateFarmer = vi.fn(async () => true);
    const notify = vi.fn(async () => {});
    const service = createFarmersService(fakeStore({ updateFarmer }), notify);
    const profile = await service.update(ramesh.id, { phone: '9822222222' }, 2);
    expect(updateFarmer).toHaveBeenCalledWith(ramesh.id, { phone: '9822222222' }, 2);
    expect(notify).toHaveBeenCalledWith({ name: FARMER_CHANGED, data: { id: ramesh.id } });
    expect(profile.id).toBe(ramesh.id);
  });

  it('says so when the farmer does not exist, and announces nothing', async () => {
    const notify = vi.fn(async () => {});
    const service = createFarmersService(fakeStore({ updateFarmer: async () => false }), notify);
    await expect(service.update(99, { fullName: 'A B' }, 2)).rejects.toMatchObject({ status: 404 });
    expect(notify).not.toHaveBeenCalled();
  });
});
