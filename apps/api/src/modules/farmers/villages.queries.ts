// SQL for adding villages found on the map. A village belongs to one of our districts, and the
// UNIQUE (district_id, name) constraint keeps two staff from saving the same one twice.

import { sql, type Kysely } from 'kysely';
import type { VillageItem } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';

export interface DistrictRow {
  id: number;
  name: string;
}

export interface NewVillage {
  districtId: number;
  name: string;
  latitude: number;
  longitude: number;
}

/** Everything the villages service needs from the database. Tests replace it with a fake. */
export interface VillagesStore {
  listDistricts(): Promise<DistrictRow[]>;
  /** Names (lower case) already saved in each of these districts, so the map does not offer them twice. */
  findSavedNames(districtIds: number[], names: string[]): Promise<{ districtId: number; name: string }[]>;
  /** The saved village with this name in the district, compared without case. */
  findVillage(districtId: number, name: string): Promise<VillageItem | undefined>;
  /** Saves the village, or returns undefined when another request saved the same name first. */
  insertVillage(village: NewVillage): Promise<VillageItem | undefined>;
}

// village.latitude and longitude are numeric(9,6).
const COORDINATE_DECIMALS = 6;

export function createVillagesStore(db: Kysely<Database>): VillagesStore {
  const villageWithDistrict = () =>
    db
      .selectFrom('village')
      .innerJoin('district', 'district.id', 'village.district_id')
      .select(['village.id', 'village.name', 'village.name_hi', 'district.name as district_name']);

  const toItem = (row: { id: number; name: string; name_hi: string | null; district_name: string }) => ({
    id: Number(row.id),
    name: row.name,
    nameHi: row.name_hi,
    districtName: row.district_name,
  });

  return {
    async listDistricts() {
      // A handful of rows of reference data, so one bounded read is enough.
      const rows = await db.selectFrom('district').select(['id', 'name']).orderBy('id').limit(100).execute();
      return rows.map((row) => ({ id: Number(row.id), name: row.name }));
    },

    async findSavedNames(districtIds, names) {
      if (districtIds.length === 0 || names.length === 0) return [];
      const rows = await db
        .selectFrom('village')
        .select(['district_id', sql<string>`lower(name)`.as('name')])
        .where('district_id', 'in', districtIds)
        .where(sql<string>`lower(name)`, 'in', names)
        .execute();
      return rows.map((row) => ({ districtId: Number(row.district_id), name: row.name }));
    },

    async findVillage(districtId, name) {
      const row = await villageWithDistrict()
        .where('village.district_id', '=', districtId)
        .where(sql<string>`lower(village.name)`, '=', name.toLowerCase())
        .orderBy('village.id')
        .executeTakeFirst();
      return row ? toItem(row) : undefined;
    },

    async insertVillage(village) {
      const inserted = await db
        .insertInto('village')
        .values({
          district_id: village.districtId,
          name: village.name,
          latitude: village.latitude.toFixed(COORDINATE_DECIMALS),
          longitude: village.longitude.toFixed(COORDINATE_DECIMALS),
        })
        .onConflict((oc) => oc.columns(['district_id', 'name']).doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!inserted) return undefined;
      const row = await villageWithDistrict().where('village.id', '=', inserted.id).executeTakeFirstOrThrow();
      return toItem(row);
    },
  };
}
