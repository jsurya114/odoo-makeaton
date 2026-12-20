// All SQL for booking requests. Logging a contact runs in one transaction under an advisory lock on the
// phone number, so two calls from one number at the same moment cannot both start a request.

import { sql, type ExpressionBuilder, type Kysely } from 'kysely';
import type {
  LanguageCode,
  RequestChannel,
  RequestItem,
  RequestListQuery,
  RequestStatus,
} from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { withTransaction } from '../../lib/db.ts';

export interface ContactToLog {
  channel: RequestChannel;
  callerPhone: string;
  rentalServiceId?: number | undefined;
  note?: string | undefined;
  receivedAt: Date;
}

export interface HarvestBooking {
  farmerId: number;
  fullName: string;
  phone: string;
  language: LanguageCode;
  isHarvest: boolean;
  isFinished: boolean;
  /** Null when no straw reaper service is set up, so the offer can be refused clearly. */
  strawReaperServiceId: number | null;
}

export interface FollowUpToLog {
  parentBookingId: number;
  farmerId: number;
  callerPhone: string;
  rentalServiceId: number;
  receivedAt: Date;
}

type ListFilters = Pick<RequestListQuery, 'status' | 'channel'>;
type PageParameters = Pick<RequestListQuery, 'page' | 'pageSize'>;

/** Everything the requests service needs from the database. Tests replace it with a fake. */
export interface RequestsStore {
  /** Starts a request, or joins the caller's open one (keeping the earliest time). Returns its id. */
  logOrMerge(contact: ContactToLog): Promise<{ id: number; merged: boolean }>;
  find(id: number): Promise<RequestItem | undefined>;
  list(filters: ListFilters, page: PageParameters): Promise<RequestItem[]>;
  count(filters: ListFilters): Promise<number>;
  /** Moves a new request to called_back. Returns false when it was not new any more. */
  markCalledBack(id: number, userId: number, farmerId: number): Promise<boolean>;
  findHarvestBooking(bookingId: number): Promise<HarvestBooking | undefined>;
  logFollowUp(followUp: FollowUpToLog): Promise<{ id: number; created: boolean }>;
}

const HARVEST_SERVICE = 'combine_harvester';
const STRAW_REAPER_SERVICE = 'straw_reaper';

// A new request can join an open one from the same number on any channel a person starts. A group request
// and a harvest follow-up are different things and stay separate.
const MERGEABLE_CHANNELS: RequestChannel[] = ['call', 'missed_call', 'whatsapp_voice', 'walk_in'];

// One place builds the filter, so the page of rows and its count always agree.
function matchesFilters(
  eb: ExpressionBuilder<Database, 'booking_request'>,
  { status, channel }: ListFilters,
) {
  const conditions = [eb('booking_request.status', '=', status)];
  if (channel) conditions.push(eb('booking_request.channel', '=', channel));
  return eb.and(conditions);
}

const toItem = (row: Record<string, unknown>): RequestItem => ({
  id: Number(row.id),
  channel: row.channel as RequestChannel,
  callerPhone: String(row.caller_phone),
  farmerId: row.farmer_id === null ? null : Number(row.farmer_id),
  farmerName: (row.farmer_name as string | null) ?? null,
  serviceName: (row.service_name as string | null) ?? null,
  note: (row.note as string | null) ?? null,
  receivedAt: new Date(row.received_at as string).toISOString(),
  status: row.status as RequestStatus,
  handledAt: row.handled_at ? new Date(row.handled_at as string).toISOString() : null,
});

export function createRequestsStore(db: Kysely<Database>): RequestsStore {
  const withNames = () =>
    db
      .selectFrom('booking_request')
      .leftJoin('farmer', 'farmer.id', 'booking_request.farmer_id')
      .leftJoin('rental_service', 'rental_service.id', 'booking_request.rental_service_id')
      .select([
        'booking_request.id',
        'booking_request.channel',
        'booking_request.caller_phone',
        'booking_request.farmer_id',
        'farmer.full_name as farmer_name',
        'rental_service.name as service_name',
        'booking_request.note',
        'booking_request.received_at',
        'booking_request.status',
        'booking_request.handled_at',
      ]);

  return {
    logOrMerge(contact) {
      return withTransaction(db, async (trx) => {
        await sql`SELECT pg_advisory_xact_lock(hashtext(${'booking_request:' + contact.callerPhone}))`.execute(
          trx,
        );
        const open = await trx
          .selectFrom('booking_request')
          .select(['id', 'note', 'rental_service_id'])
          .where('caller_phone', '=', contact.callerPhone)
          .where('status', '=', 'new')
          // Only a repeat of the same kind of contact is a duplicate. A voice note after a missed call, or a
          // walk-in, is a different source and keeps its own request and time (PS-1).
          .where('channel', '=', contact.channel)
          .where('channel', 'in', MERGEABLE_CHANNELS)
          // A second service request is a second job: it merges only when it adds no conflicting service.
          .$call((qb) =>
            contact.rentalServiceId === undefined
              ? qb
              : qb.where((eb) =>
                  eb.or([
                    eb('rental_service_id', 'is', null),
                    eb('rental_service_id', '=', contact.rentalServiceId!),
                  ]),
                ),
          )
          .orderBy('received_at')
          .orderBy('id')
          .limit(1)
          .forUpdate()
          .executeTakeFirst();

        if (open) {
          // Same source and no conflicting service, so this is the same request again. The caller keeps their place
          // in the queue (the earliest time wins), a new note is added, and a service fills a blank, never replaces one.
          const note = contact.note ? [open.note, contact.note].filter(Boolean).join('\n') : open.note;
          await trx
            .updateTable('booking_request')
            .set({
              received_at: sql`least(received_at, ${contact.receivedAt.toISOString()}::timestamptz)`,
              note,
              rental_service_id: open.rental_service_id ?? contact.rentalServiceId ?? null,
            })
            .where('id', '=', open.id)
            .execute();
          return { id: Number(open.id), merged: true };
        }

        const created = await trx
          .insertInto('booking_request')
          .values({
            channel: contact.channel,
            caller_phone: contact.callerPhone,
            rental_service_id: contact.rentalServiceId ?? null,
            note: contact.note ?? null,
            received_at: contact.receivedAt.toISOString(),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        return { id: Number(created.id), merged: false };
      });
    },

    async find(id) {
      const row = await withNames().where('booking_request.id', '=', id).executeTakeFirst();
      return row ? toItem(row) : undefined;
    },

    async list(filters, page) {
      const rows = await withNames()
        .where((eb) => matchesFilters(eb, filters))
        // Oldest first: the person who called first is served first. id breaks ties between equal times.
        .orderBy('booking_request.received_at')
        .orderBy('booking_request.id')
        .limit(page.pageSize)
        .offset(getOffset(page))
        .execute();
      return rows.map(toItem);
    },

    async count(filters) {
      const row = await db
        .selectFrom('booking_request')
        .select((eb) => eb.fn.countAll().as('total'))
        .where((eb) => matchesFilters(eb, filters))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async markCalledBack(id, userId, farmerId) {
      const row = await db
        .updateTable('booking_request')
        .set({ status: 'called_back', farmer_id: farmerId, handled_by: userId, handled_at: sql`now()` })
        .where('id', '=', id)
        .where('status', '=', 'new')
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },

    async findHarvestBooking(bookingId) {
      const row = await db
        .selectFrom('booking as b')
        .innerJoin('farmer as f', 'f.id', 'b.farmer_id')
        .innerJoin('rental_service as rs', 'rs.id', 'b.rental_service_id')
        .leftJoin('job_card as jc', 'jc.booking_id', 'b.id')
        .select([
          'f.id as farmer_id',
          'f.full_name',
          'f.phone',
          'f.preferred_language',
          'rs.code as service_code',
          'jc.ended_at',
          (eb) =>
            eb
              .selectFrom('rental_service')
              .select('id')
              .where('code', '=', STRAW_REAPER_SERVICE)
              .as('straw_reaper_service_id'),
        ])
        .where('b.id', '=', bookingId)
        .executeTakeFirst();
      if (!row) return undefined;
      return {
        farmerId: Number(row.farmer_id),
        fullName: String(row.full_name),
        phone: String(row.phone),
        language: row.preferred_language as LanguageCode,
        isHarvest: row.service_code === HARVEST_SERVICE,
        isFinished: row.ended_at !== null,
        strawReaperServiceId:
          row.straw_reaper_service_id === null ? null : Number(row.straw_reaper_service_id),
      };
    },

    logFollowUp(followUp) {
      return withTransaction(db, async (trx) => {
        await sql`SELECT pg_advisory_xact_lock(hashtext(${'booking_request:followup:' + followUp.parentBookingId}))`.execute(
          trx,
        );
        const existing = await trx
          .selectFrom('booking_request')
          .select('id')
          .where('channel', '=', 'system_followup')
          .where('parent_booking_id', '=', followUp.parentBookingId)
          .executeTakeFirst();
        if (existing) return { id: Number(existing.id), created: false };

        const created = await trx
          .insertInto('booking_request')
          .values({
            channel: 'system_followup',
            caller_phone: followUp.callerPhone,
            farmer_id: followUp.farmerId,
            rental_service_id: followUp.rentalServiceId,
            parent_booking_id: followUp.parentBookingId,
            received_at: followUp.receivedAt.toISOString(),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        return { id: Number(created.id), created: true };
      });
    },
  };
}
