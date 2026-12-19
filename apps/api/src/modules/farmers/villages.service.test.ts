// Proves the village rules without a database or the network: map places are matched to our districts,
// places we already have are not offered twice, a failed map search falls back quietly, and saving a place
// reuses a village that is already there.

import { describe, expect, it, vi } from 'vitest';
import type { VillageItem } from '@dharti/shared';
import type { Place } from './place-search.ts';
import type { VillagesStore } from './villages.queries.ts';
import { createVillagesService } from './villages.service.ts';

const districts = [
  { id: 1, name: 'Indore' },
  { id: 2, name: 'Dewas' },
];

function place(overrides: Partial<Place>): Place {
  return {
    key: 'N1',
    name: 'Hatod',
    areaNames: ['Indore'],
    stateName: 'Madhya Pradesh',
    latitude: 22.796,
    longitude: 75.737,
    ...overrides,
  };
}

const hatod: VillageItem = { id: 41, name: 'Hatod', nameHi: null, districtName: 'Indore' };

function fakeStore(overrides: Partial<VillagesStore> = {}): VillagesStore {
  return {
    listDistricts: async () => districts,
    findSavedNames: async () => [],
    findVillage: async () => undefined,
    insertVillage: async () => hatod,
    ...overrides,
  };
}

describe('lookup', () => {
  it('matches each place to our district, also when OpenStreetMap says "District"', async () => {
    const search = async () => [
      place({}),
      place({ key: 'N2', name: 'Kheda', areaNames: ['Dewas District'] }),
    ];
    const result = await createVillagesService(fakeStore(), search).lookup('ha');
    expect(result.available).toBe(true);
    expect(result.items.map((item) => [item.name, item.districtId, item.districtName])).toEqual([
      ['Hatod', 1, 'Indore'],
      ['Kheda', 2, 'Dewas'],
    ]);
  });

  it('tries every area name before calling a place outside our districts', async () => {
    const search = async () => [place({ areaNames: ['Sanwer Tehsil', 'Indore'] })];
    expect((await createVillagesService(fakeStore(), search).lookup('ha')).items[0]?.districtId).toBe(1);
  });

  it('lists places outside our districts last, without a district id', async () => {
    const search = async () => [
      place({ key: 'N9', name: 'Hatta', areaNames: ['Damoh'] }),
      place({ key: 'N1', name: 'Hatod' }),
    ];
    const { items } = await createVillagesService(fakeStore(), search).lookup('hat');
    expect(items.map((item) => [item.name, item.districtId, item.districtName])).toEqual([
      ['Hatod', 1, 'Indore'],
      ['Hatta', null, 'Damoh'],
    ]);
  });

  it('leaves out places we already have, whatever their case', async () => {
    const findSavedNames = vi.fn(async () => [{ districtId: 1, name: 'hatod' }]);
    const search = async () => [place({ name: 'HATOD' }), place({ key: 'N2', name: 'Hatodi' })];
    const { items } = await createVillagesService(fakeStore({ findSavedNames }), search).lookup('hat');
    expect(items.map((item) => item.name)).toEqual(['Hatodi']);
    expect(findSavedNames).toHaveBeenCalledWith([1], ['hatod', 'hatodi']);
  });

  it('shows at most eight places', async () => {
    const search = async () =>
      Array.from({ length: 12 }, (_, i) => place({ key: `N${i}`, name: `Village ${i}` }));
    expect((await createVillagesService(fakeStore(), search).lookup('vi')).items).toHaveLength(8);
  });

  it('reports the map as unavailable when it is switched off', async () => {
    expect(await createVillagesService(fakeStore(), undefined).lookup('ha')).toEqual({
      available: false,
      items: [],
    });
  });

  it('reports the map as unavailable, instead of failing, when the search fails', async () => {
    const search = async () => Promise.reject(new Error('timeout'));
    expect(await createVillagesService(fakeStore(), search).lookup('ha')).toEqual({
      available: false,
      items: [],
    });
  });
});

describe('add', () => {
  const input = { name: 'Hatod', districtId: 1, latitude: 22.796, longitude: 75.737 };

  it('saves a new village', async () => {
    const insertVillage = vi.fn(async () => hatod);
    const result = await createVillagesService(fakeStore({ insertVillage }), undefined).add(input);
    expect(result).toEqual({ village: hatod, created: true });
    expect(insertVillage).toHaveBeenCalledWith(input);
  });

  it('reuses a village already saved under that name', async () => {
    const insertVillage = vi.fn(async () => hatod);
    const store = fakeStore({ findVillage: async () => hatod, insertVillage });
    expect(await createVillagesService(store, undefined).add(input)).toEqual({
      village: hatod,
      created: false,
    });
    expect(insertVillage).not.toHaveBeenCalled();
  });

  it('reuses the village another request saved a moment earlier', async () => {
    const findVillage = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(hatod);
    const store = fakeStore({ findVillage, insertVillage: async () => undefined });
    expect(await createVillagesService(store, undefined).add(input)).toEqual({
      village: hatod,
      created: false,
    });
  });

  it('refuses a district we do not serve', async () => {
    await expect(
      createVillagesService(fakeStore(), undefined).add({ ...input, districtId: 9 }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'BAD_DISTRICT',
      fields: { districtId: expect.any(String) },
    });
  });
});
