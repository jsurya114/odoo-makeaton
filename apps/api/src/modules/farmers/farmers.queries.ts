// All SQL for farmers and their fields. Money comes from the farmer_balance view as decimal text,
// so no amount is ever added up in JavaScript.

import { sql, type ExpressionBuilder, type Kysely } from 'kysely';
import type {
  AreaUnit,
  FarmerBookingItem,
  FarmerCreateInput,
  FarmerUpdateInput,
  FarmerListItem,
  FarmerListQuery,
  ListQuery,
  VillageItem,
  FarmerProfile,
  FarmerToolOut,
  FieldItem,
  LanguageCode,
} from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import { withTransaction, type Database } from '../../lib/db.ts';
import { dateText } from '../../lib/sql.ts';

/** How many recent bookings and open tools a profile shows. The full lists have their own screens. */
export const PROFILE_ROW_LIMIT = 10;

type ListFilters = Pick<FarmerListQuery, 'q' | 'villageId' | 'login'>;
type PageParameters = Pick<FarmerListQuery, 'page' | 'pageSize'>;
type FarmerBase = Omit<FarmerProfile, 'fieldCount' | 'khata' | 'bookings' | 'toolsOut'>;

export interface NewField {
  villageId: number;
  label: string;
  areaAcres: string;
  enteredArea: string;
  enteredUnit: AreaUnit;
}

/** Everything the farmers service needs from the database. Tests replace it with a fake. */
export interface FarmersStore {
  listFarmers(query: FarmerListQuery): Promise<FarmerListItem[]>;
  countFarmers(filters: ListFilters): Promise<number>;
  findFarmer(id: number): Promise<FarmerBase | undefined>;
  findFarmerIdByPhone(phone: string): Promise<number | undefined>;
  countFields(farmerId: number): Promise<number>;
  findKhata(farmerId: number): Promise<FarmerProfile['khata']>;
  countBookings(farmerId: number): Promise<number>;
  recentBookings(farmerId: number): Promise<FarmerBookingItem[]>;
  openTools(farmerId: number): Promise<FarmerToolOut[]>;
  insertFarmer(input: FarmerCreateInput): Promise<{ id: number }>;
  /** Saves the changes, keeps the farmer's login (if any) in step and writes the audit row. False if there is no such farmer. */
  updateFarmer(id: number, changes: FarmerUpdateInput, actorId: number): Promise<boolean>;
  listFields(farmerId: number, page: PageParameters): Promise<FieldItem[]>;
  /** The district's acres per bigha for a village, or undefined when the village does not exist. */
  findAcresPerBigha(villageId: number): Promise<string | undefined>;
  insertField(farmerId: number, field: NewField): Promise<FieldItem>;
  /** Villages for the pickers, matched by name in either language and ordered by name. */
  listVillages(query: Pick<ListQuery, 'q' | 'page' | 'pageSize'>): Promise<VillageItem[]>;
  countVillages(q: string | undefined): Promise<number>;
}

// LIKE treats % and _ as wildcards; a search for "50%" must look for the text, not match everything.
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}

// One place builds the filter, so the page of rows and its count always agree.
function matchesFilters(
  eb: ExpressionBuilder<Database, 'farmer' | 'village'>,
  { q, villageId, login }: ListFilters,
) {
  const conditions = [];
  if (villageId !== undefined) conditions.push(eb('farmer.village_id', '=', villageId));
  // A sign-up nobody in the office has checked yet.
  if (login === 'waiting')
    conditions.push(
      eb.exists(
        eb
          .selectFrom('farmer_account as fa')
          .select('fa.user_id')
          .whereRef('fa.farmer_id', '=', 'farmer.id')
          .where('fa.granted_by', 'is', null),
      ),
    );
  if (q) {
    const text = escapeLike(q);
    conditions.push(
      eb.or([
        eb('farmer.full_name', 'ilike', `%${text}%`),
        eb('farmer.phone', 'like', `${text}%`),
        eb('village.name', 'ilike', `%${text}%`),
        eb('village.name_hi', 'ilike', `%${text}%`),
      ]),
    );
  }
  return eb.and(conditions);
}

/**
 * A khata total adds up many rows, so it can be larger than one numeric(12,2) money value. round() keeps two
 * decimals without narrowing the total the way a numeric(12,2) cast would.
 */
const sumText = (column: string, alias: string) => sql<string>`round(${sql.ref(column)}, 2)::text`.as(alias);

const toFieldItem = (row: Record<string, unknown>): FieldItem => ({
  id: Number(row.id),
  villageId: Number(row.village_id),
  label: String(row.label),
  areaAcres: String(row.area_acres),
  enteredArea: String(row.entered_area),
  enteredUnit: row.entered_unit as AreaUnit,
});

const FIELD_COLUMNS = ['id', 'village_id', 'label', 'area_acres', 'entered_area', 'entered_unit'] as const;

export function createFarmersStore(db: Kysely<Database>): FarmersStore {
  const farmerWithVillage = () =>
    db.selectFrom('farmer').innerJoin('village', 'village.id', 'farmer.village_id');

  return {
    async listFarmers(query) {
      const rows = await farmerWithVillage()
        .select([
          'farmer.id',
          'farmer.full_name',
          'farmer.phone',
          'farmer.village_id',
          'village.name as village_name',
          'village.name_hi as village_name_hi',
        ])
        .where((eb) => matchesFilters(eb, query))
        // id is the tie-breaker, so a page never skips or repeats a farmer.
        .$call((qb) =>
          query.sort === 'newest' ? qb.orderBy('farmer.created_at', 'desc') : qb.orderBy('farmer.full_name'),
        )
        .orderBy('farmer.id')
        .limit(query.pageSize)
        .offset(getOffset(query))
        .execute();
      return rows.map((row) => ({
        id: Number(row.id),
        fullName: row.full_name,
        phone: row.phone,
        villageId: Number(row.village_id),
        villageName: row.village_name,
        villageNameHi: row.village_name_hi,
      }));
    },

    async countFarmers(filters) {
      const row = await farmerWithVillage()
        .select((eb) => eb.fn.countAll().as('total'))
        .where((eb) => matchesFilters(eb, filters))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async findFarmer(id) {
      const row = await farmerWithVillage()
        .leftJoin('farmer_group', 'farmer_group.id', 'farmer.farmer_group_id')
        .select([
          'farmer.id',
          'farmer.full_name',
          'farmer.phone',
          'farmer.village_id',
          'farmer.preferred_language',
          'farmer.created_at',
          'village.name as village_name',
          'village.name_hi as village_name_hi',
          'farmer_group.name as group_name',
        ])
        .where('farmer.id', '=', id)
        .executeTakeFirst();
      if (!row) return undefined;
      return {
        id: Number(row.id),
        fullName: row.full_name,
        phone: row.phone,
        villageId: Number(row.village_id),
        villageName: row.village_name,
        villageNameHi: row.village_name_hi,
        preferredLanguage: row.preferred_language as LanguageCode,
        groupName: row.group_name,
        createdAt: new Date(row.created_at).toISOString(),
      };
    },

    async findFarmerIdByPhone(phone) {
      const row = await db.selectFrom('farmer').select('id').where('phone', '=', phone).executeTakeFirst();
      return row ? Number(row.id) : undefined;
    },

    async countFields(farmerId) {
      const row = await db
        .selectFrom('field')
        .select((eb) => eb.fn.countAll().as('total'))
        .where('farmer_id', '=', farmerId)
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async findKhata(farmerId) {
      const row = await db
        .selectFrom('farmer_balance')
        .select([
          sumText('total_billed', 'total_billed'),
          sumText('total_paid', 'total_paid'),
          sumText('balance_due', 'balance_due'),
          dateText<string | null>('oldest_due_on', 'oldest_due_on'),
        ])
        .where('farmer_id', '=', farmerId)
        .executeTakeFirst();
      return {
        totalBilled: row?.total_billed ?? '0.00',
        totalPaid: row?.total_paid ?? '0.00',
        balanceDue: row?.balance_due ?? '0.00',
        oldestDueOn: row?.oldest_due_on ?? null,
      };
    },

    async countBookings(farmerId) {
      const row = await db
        .selectFrom('booking')
        .select((eb) => eb.fn.countAll().as('total'))
        .where('farmer_id', '=', farmerId)
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async recentBookings(farmerId) {
      const rows = await db
        .selectFrom('booking as b')
        .innerJoin('rental_service as s', 's.id', 'b.rental_service_id')
        .leftJoin('field as fl', 'fl.id', 'b.field_id')
        .select([
          'b.id',
          's.name as service_name',
          'b.status',
          dateText<string>('b.preferred_date', 'preferred_date'),
          'fl.label as field_label',
          // The slot is the work itself, after the drive: the same one the booking board shows.
          'b.queue_priority',
          'b.crop',
          sql<string>`b.estimated_quantity::text`.as('estimated_quantity'),
          sql<Date | null>`(SELECT min(ms.starts_at + make_interval(mins => ms.travel_minutes)) FROM machine_schedule ms
            WHERE ms.booking_id = b.id AND ms.kind = 'job' AND NOT ms.is_cancelled)`.as('slot_starts_at'),
          sql<
            string | null
          >`(SELECT max(schedule_work_hours(ms.starts_at, ms.ends_at, ms.travel_minutes))::text FROM machine_schedule ms
            WHERE ms.booking_id = b.id AND ms.kind = 'job' AND NOT ms.is_cancelled)`.as('slot_hours'),
        ])
        .where('b.farmer_id', '=', farmerId)
        .orderBy('b.created_at', 'desc')
        .orderBy('b.id', 'desc')
        .limit(PROFILE_ROW_LIMIT)
        .execute();
      return rows.map((row) => ({
        id: Number(row.id),
        serviceName: row.service_name,
        status: String(row.status),
        preferredDate: String(row.preferred_date),
        fieldLabel: row.field_label ?? null,
        slot:
          row.slot_starts_at && row.slot_hours
            ? { startsAt: new Date(row.slot_starts_at).toISOString(), hours: Number(row.slot_hours) }
            : null,
        priority: Number(row.queue_priority),
        crop: row.crop === null ? null : String(row.crop),
        estimatedQuantity: String(row.estimated_quantity),
      }));
    },

    async openTools(farmerId) {
      const rows = await db
        .selectFrom('tool_checkout as c')
        .innerJoin('tool as t', 't.id', 'c.tool_id')
        .select(['c.id', 't.code', 'c.checked_out_at', 'c.due_back_at'])
        .where('c.farmer_id', '=', farmerId)
        .where('c.returned_at', 'is', null)
        .orderBy('c.checked_out_at')
        .orderBy('c.id')
        .limit(PROFILE_ROW_LIMIT)
        .execute();
      return rows.map((row) => ({
        checkoutId: Number(row.id),
        toolCode: row.code,
        checkedOutAt: new Date(row.checked_out_at).toISOString(),
        dueBackAt: row.due_back_at ? new Date(row.due_back_at).toISOString() : null,
      }));
    },

    async insertFarmer(input) {
      const row = await db
        .insertInto('farmer')
        .values({
          full_name: input.fullName,
          phone: input.phone,
          village_id: input.villageId,
          farmer_group_id: input.farmerGroupId ?? null,
          preferred_language: input.preferredLanguage,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return { id: Number(row.id) };
    },

    async updateFarmer(id, changes, actorId) {
      return withTransaction(db, async (trx) => {
        const farmer = await trx
          .selectFrom('farmer')
          .select('phone')
          .where('id', '=', id)
          .forUpdate()
          .executeTakeFirst();
        if (!farmer) return false;
        const saved = await trx
          .updateTable('farmer')
          .set({
            ...(changes.fullName !== undefined ? { full_name: changes.fullName } : {}),
            ...(changes.phone !== undefined ? { phone: changes.phone } : {}),
            ...(changes.villageId !== undefined ? { village_id: changes.villageId } : {}),
            ...(changes.preferredLanguage !== undefined
              ? { preferred_language: changes.preferredLanguage }
              : {}),
          })
          .where('id', '=', id)
          .returning(['full_name', 'phone'])
          .executeTakeFirstOrThrow();
        // The farmer's login copies their name and phone. They sign in with the phone, so a new phone ends the
        // sessions that were open under the old one.
        const phoneChanged = saved.phone !== farmer.phone;
        if (changes.fullName !== undefined || phoneChanged) {
          await trx
            .updateTable('app_user')
            .set({
              full_name: saved.full_name,
              phone: saved.phone,
              ...(phoneChanged ? { session_version: sql`session_version + 1` } : {}),
            })
            .where('id', 'in', trx.selectFrom('farmer_account').select('user_id').where('farmer_id', '=', id))
            .execute();
        }
        // Only the names of what changed are kept: the values are the farmer's personal details.
        await trx
          .insertInto('audit_log')
          .values({
            actor_id: actorId,
            action: 'farmer_updated',
            entity: 'farmer',
            entity_id: id,
            details: JSON.stringify({
              changed: Object.entries(changes)
                .filter(([, value]) => value !== undefined)
                .map(([name]) => name),
            }),
          })
          .execute();
        return true;
      });
    },

    async listFields(farmerId, page) {
      const rows = await db
        .selectFrom('field')
        .select([...FIELD_COLUMNS])
        .where('farmer_id', '=', farmerId)
        .orderBy('label')
        .orderBy('id')
        .limit(page.pageSize)
        .offset(getOffset(page))
        .execute();
      return rows.map(toFieldItem);
    },

    async findAcresPerBigha(villageId) {
      const row = await db
        .selectFrom('village as v')
        .innerJoin('district as d', 'd.id', 'v.district_id')
        .select('d.acres_per_bigha')
        .where('v.id', '=', villageId)
        .executeTakeFirst();
      return row ? String(row.acres_per_bigha) : undefined;
    },

    async insertField(farmerId, field) {
      const row = await db
        .insertInto('field')
        .values({
          farmer_id: farmerId,
          village_id: field.villageId,
          label: field.label,
          area_acres: field.areaAcres,
          entered_area: field.enteredArea,
          entered_unit: field.enteredUnit,
        })
        .returning([...FIELD_COLUMNS])
        .executeTakeFirstOrThrow();
      return toFieldItem(row);
    },

    async listVillages(query) {
      const rows = await villagesMatching(db, query.q)
        .select(['village.id', 'village.name', 'village.name_hi', 'district.name as district_name'])
        .orderBy('village.name')
        .orderBy('village.id')
        .limit(query.pageSize)
        .offset(getOffset(query))
        .execute();
      return rows.map((row) => ({
        id: Number(row.id),
        name: row.name,
        nameHi: row.name_hi,
        districtName: row.district_name,
      }));
    },

    async countVillages(q) {
      const row = await villagesMatching(db, q)
        .select((eb) => eb.fn.countAll().as('total'))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },
  };
}

// One place builds the village filter, so the page of rows and its count always agree.
function villagesMatching(db: Kysely<Database>, q: string | undefined) {
  const text = q ? escapeLike(q) : undefined;
  return db
    .selectFrom('village')
    .innerJoin('district', 'district.id', 'village.district_id')
    .$call((qb) =>
      text === undefined
        ? qb
        : qb.where((eb) =>
            eb.or([eb('village.name', 'ilike', `%${text}%`), eb('village.name_hi', 'ilike', `%${text}%`)]),
          ),
    );
}
