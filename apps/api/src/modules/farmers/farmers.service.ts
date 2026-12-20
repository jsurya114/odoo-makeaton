// Farmer rules (PS-2, PS-4): who can be found, what a profile shows, and how a field's size is saved.
// A field is stored once in acres; what the farmer said ("12 bigha") is kept beside it.

import type {
  FarmerCreateInput,
  FarmerListItem,
  FarmerListQuery,
  FarmerProfile,
  FarmerUpdateInput,
  FieldCreateInput,
  FieldItem,
  ListQuery,
  PageResult,
  VillageItem,
} from '@dharti/shared';
import { MAX_FIELD_ACRES, createPageResult, toAcres } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import { logger } from '../../lib/logger.ts';
import type { Notifier } from '../../lib/events.ts';
import type { FarmersStore } from './farmers.queries.ts';

export const FARMER_CHANGED = 'farmer.changed';

type PageParameters = Pick<FarmerListQuery, 'page' | 'pageSize'>;

export interface FarmersService {
  list(query: FarmerListQuery): Promise<PageResult<FarmerListItem>>;
  profile(id: number): Promise<FarmerProfile>;
  /** For other modules: the id of the farmer who owns this phone number, if any. */
  findIdByPhone(phone: string): Promise<number | undefined>;
  create(input: FarmerCreateInput): Promise<FarmerProfile>;
  /** The office corrects a farmer's details. `actorId` is the office user, for the audit log. */
  update(id: number, input: FarmerUpdateInput, actorId: number): Promise<FarmerProfile>;
  listFields(farmerId: number, page: PageParameters): Promise<PageResult<FieldItem>>;
  addField(farmerId: number, input: FieldCreateInput): Promise<FieldItem>;
  listVillages(query: ListQuery): Promise<PageResult<VillageItem>>;
}

export function createFarmersService(store: FarmersStore, notify: Notifier): FarmersService {
  // The record is already saved when we announce it, so a failed announcement is logged, not returned as an error.
  async function announce(id: number): Promise<void> {
    try {
      await notify({ name: FARMER_CHANGED, data: { id } });
    } catch (error) {
      logger.warn('Could not announce a farmer change', { id, error: String(error) });
    }
  }

  async function requireFarmer(id: number): Promise<void> {
    if (!(await store.findFarmer(id))) throw new HttpError(404, 'Farmer not found');
  }

  async function profile(id: number): Promise<FarmerProfile> {
    const farmer = await store.findFarmer(id);
    if (!farmer) throw new HttpError(404, 'Farmer not found');
    // Five independent reads, so they run together rather than one after another.
    const [fieldCount, khata, bookingTotal, recent, toolsOut] = await Promise.all([
      store.countFields(id),
      store.findKhata(id),
      store.countBookings(id),
      store.recentBookings(id),
      store.openTools(id),
    ]);
    return { ...farmer, fieldCount, khata, bookings: { total: bookingTotal, recent }, toolsOut };
  }

  return {
    async list(query) {
      const [items, total] = await Promise.all([store.listFarmers(query), store.countFarmers(query)]);
      return createPageResult(items, total, query);
    },

    async listVillages(query) {
      const [items, total] = await Promise.all([store.listVillages(query), store.countVillages(query.q)]);
      return createPageResult(items, total, query);
    },

    profile,

    findIdByPhone: (phone) => store.findFarmerIdByPhone(phone),

    async create(input) {
      const { id } = await store.insertFarmer(input);
      await announce(id);
      return profile(id);
    },

    async update(id, input, actorId) {
      if (!(await store.updateFarmer(id, input, actorId))) throw new HttpError(404, 'Farmer not found');
      await announce(id);
      return profile(id);
    },

    async listFields(farmerId, page) {
      await requireFarmer(farmerId);
      const [items, total] = await Promise.all([
        store.listFields(farmerId, page),
        store.countFields(farmerId),
      ]);
      return createPageResult(items, total, page);
    },

    async addField(farmerId, input) {
      await requireFarmer(farmerId);
      // PS-4: a bigha differs by district, so the factor comes from the field's village, never from the code.
      const acresPerBigha = await store.findAcresPerBigha(input.villageId);
      if (acresPerBigha === undefined) {
        throw new HttpError(
          400,
          'Choose a village from the list',
          { villageId: 'Choose a village from the list' },
          'BAD_VILLAGE',
        );
      }
      let areaAcres: string;
      try {
        areaAcres = toAcres(input.enteredArea, input.enteredUnit, acresPerBigha);
      } catch (error) {
        // Only "smaller than 0.01 acre" can get here: the schema already refused every other bad number.
        const message = error instanceof RangeError ? error.message : 'Check the field size';
        throw new HttpError(400, message, { enteredArea: message }, 'BAD_AREA');
      }
      if (Number(areaAcres) > MAX_FIELD_ACRES) {
        const message = `A field can be at most ${MAX_FIELD_ACRES} acres`;
        throw new HttpError(400, message, { enteredArea: message }, 'BAD_AREA');
      }
      const field = await store.insertField(farmerId, {
        villageId: input.villageId,
        label: input.label,
        areaAcres,
        enteredArea: input.enteredArea,
        enteredUnit: input.enteredUnit,
      });
      await announce(farmerId);
      return field;
    },
  };
}
