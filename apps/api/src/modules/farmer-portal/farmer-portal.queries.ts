// All SQL for farmer logins and the farmer's own bookings. Every booking query takes the farmer's id, so a
// farmer can never be given another farmer's row.

import { sql, type Kysely } from 'kysely';
import type { FarmerSignupInput, PortalBooking, PortalListQuery, PortalStage } from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import { withTransaction, type Database } from '../../lib/db.ts';
import { dateText, moneyText, numberText } from '../../lib/sql.ts';
import { createFarmersStore } from '../farmers/farmers.queries.ts';

export interface FarmerLogin {
  /** False while a sign-up waits for the office to check the number. */
  isGranted: boolean;
  createdAt: string;
}

/** Everything the portal service needs from the database. Tests replace it with a fake. */
export interface FarmerPortalStore {
  /** The farmer a login belongs to, or undefined when the user is not linked to one. */
  findFarmerId(userId: number): Promise<number | undefined>;
  findLogin(farmerId: number): Promise<FarmerLogin | undefined>;
  /** Saves the farmer, a closed login and the link between them, or none of the three. Returns the farmer's id. */
  signUp(input: FarmerSignupInput, secretHash: string): Promise<number>;
  /**
   * Gives a farmer a login, opens one they asked for, or sets a new PIN. Every session from before ends.
   * False when there is no such farmer.
   */
  grantAccess(farmerId: number, pinHash: string, officeUserId: number): Promise<boolean>;
  listBookings(farmerId: number, page: PortalListQuery): Promise<PortalBooking[]>;
  countBookings(farmerId: number): Promise<number>;
  findBooking(farmerId: number, bookingId: number): Promise<PortalBooking | undefined>;
}

/** The job card says more than the booking's status, so it decides first. */
function stageOf(row: Record<string, unknown>): PortalStage {
  if (row.status === 'cancelled') return 'cancelled';
  if (row.job_card_id !== null) {
    if (row.farmer_confirmed_at) return 'confirmed';
    if (!row.ended_at) return 'working';
    return row.farmer_dispute_note === null ? 'to_confirm' : 'disputed';
  }
  return row.status === 'queued' ? 'queued' : 'scheduled';
}

const isoOrNull = (value: unknown): string | null => (value ? new Date(value as string).toISOString() : null);
const textOrNull = (value: unknown): string | null => (value as string | null) ?? null;

const toBooking = (row: Record<string, unknown>): PortalBooking => ({
  id: Number(row.id),
  stage: stageOf(row),
  serviceName: String(row.service_name),
  serviceNameHi: textOrNull(row.service_name_hi),
  billingUnit: row.billing_unit as PortalBooking['billingUnit'],
  quotedRate: String(row.quoted_rate),
  estimatedQuantity: String(row.estimated_quantity),
  preferredDate: String(row.preferred_date),
  fieldLabel: textOrNull(row.field_label),
  areaAcres: textOrNull(row.area_acres),
  queuePosition: row.queue_position === null ? null : Number(row.queue_position),
  startsAt: isoOrNull(row.starts_at),
  endsAt: isoOrNull(row.ends_at),
  machineCodes: (row.machine_codes as string[] | null) ?? [],
  operatorName: textOrNull(row.operator_name),
  operatorPhone: textOrNull(row.operator_phone),
  jobCardId: row.job_card_id === null ? null : Number(row.job_card_id),
  cancelReason: textOrNull(row.cancel_reason),
});

/** One farmer's bookings with their slot, machines, operator and job card. */
function bookingsOf(db: Kysely<Database>, farmerId: number) {
  return db
    .selectFrom('booking as b')
    .innerJoin('rental_service as rs', 'rs.id', 'b.rental_service_id')
    .leftJoin('field as fl', 'fl.id', 'b.field_id')
    .leftJoin('booking_queue as q', 'q.booking_id', 'b.id')
    .leftJoin('job_card as jc', 'jc.booking_id', 'b.id')
    .select([
      'b.id',
      'b.status',
      'b.cancel_reason',
      'rs.name as service_name',
      'rs.name_hi as service_name_hi',
      'rs.billing_unit',
      moneyText('b.quoted_rate', 'quoted_rate'),
      numberText('b.estimated_quantity', 'estimated_quantity'),
      dateText<string>('b.preferred_date', 'preferred_date'),
      'fl.label as field_label',
      numberText<string | null>('fl.area_acres', 'area_acres'),
      'q.queue_position',
      'jc.id as job_card_id',
      'jc.ended_at',
      'jc.farmer_confirmed_at',
      'jc.farmer_dispute_note',
      // A job ties up a tractor and its implement, so the slot is taken over all of the booking's live blocks.
      sql`(SELECT min(ms.starts_at) FROM machine_schedule ms
           WHERE ms.booking_id = b.id AND NOT ms.is_cancelled)`.as('starts_at'),
      sql`(SELECT max(ms.ends_at) FROM machine_schedule ms
           WHERE ms.booking_id = b.id AND NOT ms.is_cancelled)`.as('ends_at'),
      sql`(SELECT array_agg(DISTINCT m.code) FROM machine_schedule ms JOIN machine m ON m.id = ms.machine_id
           WHERE ms.booking_id = b.id AND NOT ms.is_cancelled)`.as('machine_codes'),
      sql`(SELECT u.full_name FROM operator_schedule os JOIN app_user u ON u.id = os.operator_id
           WHERE os.booking_id = b.id AND NOT os.is_cancelled ORDER BY os.id LIMIT 1)`.as('operator_name'),
      sql`(SELECT u.phone FROM operator_schedule os JOIN app_user u ON u.id = os.operator_id
           WHERE os.booking_id = b.id AND NOT os.is_cancelled ORDER BY os.id LIMIT 1)`.as('operator_phone'),
    ])
    .where('b.farmer_id', '=', farmerId);
}

export function createFarmerPortalStore(db: Kysely<Database>): FarmerPortalStore {
  return {
    async findFarmerId(userId) {
      const row = await db
        .selectFrom('farmer_account')
        .select('farmer_id')
        .where('user_id', '=', userId)
        .executeTakeFirst();
      return row ? Number(row.farmer_id) : undefined;
    },

    async findLogin(farmerId) {
      const row = await db
        .selectFrom('farmer_account')
        .select(['granted_by', 'created_at'])
        .where('farmer_id', '=', farmerId)
        .executeTakeFirst();
      return row
        ? { isGranted: row.granted_by !== null, createdAt: new Date(row.created_at).toISOString() }
        : undefined;
    },

    signUp(input, secretHash) {
      return withTransaction(db, async (trx) => {
        const farmer = await createFarmersStore(trx).insertFarmer(input);
        const user = await trx
          .insertInto('app_user')
          .values({
            full_name: input.fullName,
            phone: input.phone,
            role: 'farmer',
            password_hash: secretHash,
            is_active: false,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx.insertInto('farmer_account').values({ user_id: user.id, farmer_id: farmer.id }).execute();
        return farmer.id;
      });
    },

    grantAccess(farmerId, pinHash, officeUserId) {
      return withTransaction(db, async (trx) => {
        // The farmer's row is locked, so two office users cannot both make the first login.
        const farmer = await trx
          .selectFrom('farmer')
          .select(['full_name', 'phone'])
          .where('id', '=', farmerId)
          .forUpdate()
          .executeTakeFirst();
        if (!farmer) return false;
        const login = await trx
          .selectFrom('farmer_account')
          .select(['user_id', 'granted_by'])
          .where('farmer_id', '=', farmerId)
          .executeTakeFirst();
        if (login) {
          await trx
            .updateTable('app_user')
            .set({
              password_hash: pinHash,
              session_version: sql`session_version + 1`,
              // Opens a login the farmer asked for. One the owner closed later stays closed.
              ...(login.granted_by === null ? { is_active: true } : {}),
            })
            .where('id', '=', login.user_id)
            .execute();
          if (login.granted_by === null)
            await trx
              .updateTable('farmer_account')
              .set({ granted_by: officeUserId })
              .where('user_id', '=', login.user_id)
              .execute();
        } else {
          const user = await trx
            .insertInto('app_user')
            .values({
              full_name: farmer.full_name,
              phone: farmer.phone,
              role: 'farmer',
              password_hash: pinHash,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          await trx
            .insertInto('farmer_account')
            .values({ user_id: user.id, farmer_id: farmerId, granted_by: officeUserId })
            .execute();
        }
        await trx
          .insertInto('audit_log')
          .values({
            actor_id: officeUserId,
            action: login?.granted_by ? 'farmer_pin_reset' : 'farmer_access_given',
            entity: 'farmer',
            entity_id: farmerId,
            details: '{}',
          })
          .execute();
        return true;
      });
    },

    async listBookings(farmerId, page) {
      const rows = await bookingsOf(db, farmerId)
        // Work waiting for the farmer's answer comes first, then the newest booking.
        .orderBy(sql`(jc.ended_at IS NOT NULL AND jc.farmer_confirmed_at IS NULL)`, 'desc')
        .orderBy('b.id', 'desc')
        .limit(page.pageSize)
        .offset(getOffset(page))
        .execute();
      return rows.map(toBooking);
    },

    async countBookings(farmerId) {
      const row = await db
        .selectFrom('booking')
        .select((eb) => eb.fn.countAll().as('total'))
        .where('farmer_id', '=', farmerId)
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async findBooking(farmerId, bookingId) {
      const row = await bookingsOf(db, farmerId).where('b.id', '=', bookingId).executeTakeFirst();
      return row ? toBooking(row) : undefined;
    },
  };
}
