// Village search on OpenStreetMap for the farmer form (PS-2). A place can be saved only in one of our
// districts, because a field's bigha size comes from its district (PS-4). The map is a help, never a
// dependency: when it is off or fails, staff still pick from our own villages.

import type { PlaceLookupResult, PlaceSuggestion, VillageCreateInput, VillageItem } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import type { Place, PlaceSearch } from './place-search.ts';
import type { DistrictRow, VillagesStore } from './villages.queries.ts';

/** How many map suggestions the picker shows under our own villages. */
export const MAX_PLACE_SUGGESTIONS = 8;

export interface VillagesService {
  lookup(q: string): Promise<PlaceLookupResult>;
  /** Saves a picked place as a village, or returns the one already saved under that name. */
  add(input: VillageCreateInput): Promise<{ village: VillageItem; created: boolean }>;
}

// "Indore District" and "indore" name the same district.
function normalize(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+district$/, '');
}

function findDistrict(place: Place, districts: DistrictRow[]): DistrictRow | undefined {
  for (const areaName of place.areaNames) {
    const match = districts.find((district) => normalize(district.name) === normalize(areaName));
    if (match) return match;
  }
  return undefined;
}

function toSuggestion(place: Place, districts: DistrictRow[]): PlaceSuggestion {
  const district = findDistrict(place, districts);
  return {
    key: place.key,
    name: place.name,
    districtId: district?.id ?? null,
    districtName: district?.name ?? place.areaNames[0] ?? null,
    stateName: place.stateName,
    latitude: place.latitude,
    longitude: place.longitude,
  };
}

// Places in our districts come first; the picker shows the rest greyed out so staff know why.
function inOurDistrictsFirst(a: PlaceSuggestion, b: PlaceSuggestion): number {
  return Number(a.districtId === null) - Number(b.districtId === null);
}

const UNAVAILABLE: PlaceLookupResult = { available: false, items: [] };

export function createVillagesService(
  store: VillagesStore,
  search: PlaceSearch | undefined,
): VillagesService {
  // Drops places we already have, which the picker lists from our own table above the map results.
  async function withoutSaved(items: PlaceSuggestion[]): Promise<PlaceSuggestion[]> {
    const ours = items.filter((item) => item.districtId !== null);
    const saved = await store.findSavedNames(
      [...new Set(ours.map((item) => item.districtId as number))],
      [...new Set(ours.map((item) => item.name.toLowerCase()))],
    );
    const savedKeys = new Set(saved.map((row) => `${row.districtId}:${row.name}`));
    return items.filter((item) => !savedKeys.has(`${item.districtId}:${item.name.toLowerCase()}`));
  }

  return {
    async lookup(q) {
      if (!search) return UNAVAILABLE;
      let places: Place[];
      try {
        places = await search(q);
      } catch (error) {
        logger.warn('Village search on the map failed', { error: String(error) });
        return UNAVAILABLE;
      }
      const districts = await store.listDistricts();
      const items = await withoutSaved(places.map((place) => toSuggestion(place, districts)));
      return { available: true, items: items.sort(inOurDistrictsFirst).slice(0, MAX_PLACE_SUGGESTIONS) };
    },

    async add(input) {
      const districts = await store.listDistricts();
      if (!districts.some((district) => district.id === input.districtId)) {
        const message = 'Choose a village in one of our districts';
        throw new HttpError(400, message, { districtId: message }, 'BAD_DISTRICT');
      }
      const existing = await store.findVillage(input.districtId, input.name);
      if (existing) return { village: existing, created: false };
      const inserted = await store.insertVillage(input);
      if (inserted) return { village: inserted, created: true };
      // Another request saved the same name between our read and our write.
      const raced = await store.findVillage(input.districtId, input.name);
      if (!raced) throw new HttpError(409, 'The village could not be saved; try again');
      return { village: raced, created: false };
    },
  };
}
