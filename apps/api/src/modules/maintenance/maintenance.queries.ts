// All SQL for the workshop's machines: the service due list and reporting a breakdown.
// The numbers come from the database views (machine_service_due, machine_service_budget); nothing is recounted here.

import { sql, type Kysely, type Transaction } from 'kysely';
import type { BreakdownCreateInput, LanguageCode, ServiceDueItem, ServiceDueQuery } from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { withTransaction } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';
import { createOutboxStore } from '../outbox/outbox.queries.ts';
import { createOutboxService, type OutboxService } from '../outbox/outbox.service.ts';

/** A farmer to tell about the delay, with the service name in both languages for the message. */
export interface WaitingFarmer {
  bookingId: number;
  fullName: string;
  phone: string;
  language: LanguageCode;
  serviceName: string;
  serviceNameHi: string;
}

/** What the service needs after a breakdown is saved, to send the alerts and the delay messages. */
export interface SavedBreakdown {
  maintenanceEventId: number;
  machineId: number;
  machineCode: string;
  machineTypeName: string;
  engineHours: string;
  /** Village of the job the machine was on, or null when it was not on a job. */
  village: { name: string; nameHi: string } | null;
  releasedBookingIds: number[];
  waitingFarmers: WaitingFarmer[];
  /** Active owner and staff phones, for the alert. */
  staffPhones: string[];
}

export interface MaintenanceStore {
  listServiceDue(query: ServiceDueQuery): Promise<ServiceDueItem[]>;
  countServiceDue(dueOnly: boolean): Promise<number>;
  /** Saves the breakdown, blocks the calendar and puts the jobs it hits back in the queue, in one transaction. */
  saveBreakdown(
    machineId: number,
    input: BreakdownCreateInput,
    reportedBy: number,
    now: Date,
    queueMessages: (outbox: OutboxService, saved: SavedBreakdown) => Promise<void>,
  ): Promise<SavedBreakdown>;
}

const toServiceDueItem = (row: Record<string, unknown>): ServiceDueItem => ({
  machineId: Number(row.machine_id),
  code: String(row.code),
  machineType: String(row.machine_type),
  status: String(row.status),
  engineHours: String(row.engine_hours),
  serviceIntervalHours: Number(row.service_interval_hours),
  hoursSinceService: String(row.hours_since_service),
  hoursOverdue: String(row.hours_overdue),
  isDue: Boolean(row.is_due),
  plannedHours: String(row.planned_hours),
  hoursLeft: String(row.hours_left),
});

const toWaitingFarmer = (row: Record<string, unknown>): WaitingFarmer => ({
  bookingId: Number(row.booking_id),
  fullName: String(row.full_name),
  phone: String(row.phone),
  language: row.preferred_language as LanguageCode,
  serviceName: String(row.service_name),
  serviceNameHi: String(row.service_name_hi),
});

/**
 * A job in progress keeps its slot: the breakdown starts when the slot ends, or now if the machine is idle.
 * The end time stays the database's own text: a JavaScript Date keeps only milliseconds, and a start 0.1 ms
 * before the job's end would overlap it on the calendar.
 */
async function blockStart(trx: Transaction<Database>, machineId: number, now: Date) {
  const current = await trx
    .selectFrom('machine_schedule as ms')
    .innerJoin('booking as b', 'b.id', 'ms.booking_id')
    .innerJoin('field as f', 'f.id', 'b.field_id')
    .innerJoin('village as v', 'v.id', 'f.village_id')
    .select([sql<string>`ms.ends_at::text`.as('ends_at'), 'v.name', 'v.name_hi'])
    .where('ms.machine_id', '=', machineId)
    .where('ms.kind', '=', 'job')
    .where('ms.is_cancelled', '=', false)
    .where('ms.starts_at', '<=', now.toISOString())
    .where('ms.ends_at', '>', now.toISOString())
    .executeTakeFirst();
  return current
    ? {
        startsAt: current.ends_at,
        village: { name: current.name, nameHi: current.name_hi },
      }
    : { startsAt: now.toISOString(), village: null };
}

/**
 * Scheduled jobs on this machine before it is back go back to the queue. Their place is kept, because the
 * queue orders by queued_at, which never changes. Finding them another machine is the booking engine's work.
 */
async function releaseJobs(trx: Transaction<Database>, machineId: number, from: string, until: string) {
  const rows = await trx
    .selectFrom('booking as b')
    .select('b.id')
    .where('b.status', '=', 'scheduled')
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom('machine_schedule as ms')
          .select('ms.id')
          .whereRef('ms.booking_id', '=', 'b.id')
          .where('ms.machine_id', '=', machineId)
          .where('ms.kind', '=', 'job')
          .where('ms.is_cancelled', '=', false)
          .where('ms.starts_at', '>=', from)
          .where('ms.starts_at', '<', until),
      ),
    )
    // A job card means work has already started or finished; it must keep its slot and booking state.
    .where((eb) =>
      eb.not(
        eb.exists(eb.selectFrom('job_card as jc').select('jc.id').whereRef('jc.booking_id', '=', 'b.id')),
      ),
    )
    // Serialize with cancellations and job-card creation before changing the booking state.
    .forUpdate()
    .execute();
  const ids = rows.map((row) => Number(row.id));
  if (ids.length === 0) return ids;

  const transitioned = await trx
    .updateTable('booking')
    .set({ status: 'queued' })
    .where('id', 'in', ids)
    .where('status', '=', 'scheduled')
    .where((eb) =>
      eb.not(
        eb.exists(
          eb.selectFrom('job_card as jc').select('jc.id').whereRef('jc.booking_id', '=', 'booking.id'),
        ),
      ),
    )
    .returning('id')
    .execute();
  const releasedIds = transitioned.map((row) => Number(row.id));
  if (releasedIds.length === 0) return releasedIds;

  // The whole booking goes back: a seed drill job also frees its tractor and its operator.
  await trx
    .updateTable('machine_schedule')
    .set({ is_cancelled: true })
    .where('booking_id', 'in', releasedIds)
    .where('is_cancelled', '=', false)
    .execute();
  await trx
    .updateTable('operator_schedule')
    .set({ is_cancelled: true })
    .where('booking_id', 'in', releasedIds)
    .where('is_cancelled', '=', false)
    .execute();
  return releasedIds;
}

/** Everyone still waiting for this kind of machine, and the jobs just released: all of them may be late. */
async function findWaitingFarmers(trx: Transaction<Database>, machineTypeId: number) {
  const rows = await trx
    .selectFrom('booking as b')
    .innerJoin('farmer as f', 'f.id', 'b.farmer_id')
    .innerJoin('rental_service as rs', 'rs.id', 'b.rental_service_id')
    .select([
      'b.id as booking_id',
      'f.full_name',
      'f.phone',
      'f.preferred_language',
      'rs.name as service_name',
      'rs.name_hi as service_name_hi',
    ])
    .where('b.status', '=', 'queued')
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom('service_requirement as sr')
          .select('sr.rental_service_id')
          .whereRef('sr.rental_service_id', '=', 'b.rental_service_id')
          .where('sr.machine_type_id', '=', machineTypeId),
      ),
    )
    .orderBy('b.queued_at')
    .orderBy('b.id')
    .execute();
  return rows.map(toWaitingFarmer);
}

export function createMaintenanceStore(db: Kysely<Database>): MaintenanceStore {
  const serviceDue = (dueOnly: boolean) => {
    let query = db
      .selectFrom('machine_service_due as d')
      .innerJoin('machine_service_budget as sb', 'sb.machine_id', 'd.machine_id')
      .innerJoin('machine as m', 'm.id', 'd.machine_id')
      .innerJoin('machine_type as mt', 'mt.id', 'm.machine_type_id');
    if (dueOnly) query = query.where('d.is_due', '=', true);
    return query;
  };

  return {
    async listServiceDue(query) {
      const rows = await serviceDue(query.dueOnly)
        .select([
          'd.machine_id',
          'd.code',
          'mt.name as machine_type',
          'm.status',
          sql<string>`d.engine_hours::text`.as('engine_hours'),
          'd.service_interval_hours',
          sql<string>`d.hours_since_service::text`.as('hours_since_service'),
          sql<string>`d.hours_overdue::text`.as('hours_overdue'),
          'd.is_due',
          sql<string>`sb.planned_hours::text`.as('planned_hours'),
          sql<string>`sb.hours_left::text`.as('hours_left'),
        ])
        // Most urgent first: the fewest hours left before the service. The code breaks ties.
        .orderBy('sb.hours_left')
        .orderBy('d.code')
        .limit(query.pageSize)
        .offset(getOffset(query))
        .execute();
      return rows.map(toServiceDueItem);
    },

    async countServiceDue(dueOnly) {
      const row = await serviceDue(dueOnly)
        .select((eb) => eb.fn.countAll().as('total'))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    saveBreakdown(machineId, input, reportedBy, now, queueMessages) {
      return withTransaction(db, async (trx) => {
        // Locking the machine makes two reports of the same breakdown wait for each other.
        const machine = await trx
          .selectFrom('machine')
          .select([
            'id',
            'code',
            'machine_type_id',
            'status',
            sql<string>`engine_hours::text`.as('engine_hours'),
          ])
          .where('id', '=', machineId)
          .forUpdate()
          .executeTakeFirst();
        if (!machine) throw new HttpError(404, 'Machine not found');
        if (machine.status === 'under_repair')
          throw new HttpError(409, 'This machine is already under repair', undefined, 'ALREADY_UNDER_REPAIR');
        if (machine.status === 'retired')
          throw new HttpError(409, 'This machine is retired', undefined, 'MACHINE_RETIRED');

        const start = await blockStart(trx, machineId, now);
        const { tooEarly } = await sql<{ tooEarly: boolean }>`
          SELECT ${input.expectedBackAt}::timestamptz <= ${start.startsAt}::timestamptz AS "tooEarly"
        `
          .execute(trx)
          .then((result) => result.rows[0]!);
        if (tooEarly) {
          const message = 'The job in progress runs past that time. Choose a later time';
          throw new HttpError(400, message, { expectedBackAt: message }, 'VALIDATION');
        }
        const releasedBookingIds = await releaseJobs(trx, machineId, start.startsAt, input.expectedBackAt);

        const event = await trx
          .insertInto('maintenance_event')
          .values({
            machine_id: machineId,
            kind: 'breakdown',
            reported_at: now.toISOString(),
            reported_by: reportedBy,
            engine_hours: machine.engine_hours,
            description: input.description,
            mechanic_contact: input.mechanicName ? `${input.mechanicName} (${input.mechanicPhone})` : null,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx
          .updateTable('machine')
          .set({ status: 'under_repair' })
          .where('id', '=', machineId)
          .execute();
        // Jobs, services and breakdowns share one calendar, so nobody can book the machine until it is back.
        await trx
          .insertInto('machine_schedule')
          .values({
            machine_id: machineId,
            kind: 'breakdown',
            starts_at: start.startsAt,
            ends_at: input.expectedBackAt,
            note: input.description,
          })
          .execute();

        const [type, waitingFarmers, staff] = await Promise.all([
          trx
            .selectFrom('machine_type')
            .select('name')
            .where('id', '=', machine.machine_type_id)
            .executeTakeFirstOrThrow(),
          findWaitingFarmers(trx, Number(machine.machine_type_id)),
          trx
            .selectFrom('app_user')
            .select('phone')
            .where('is_active', '=', true)
            .where('role', 'in', ['owner', 'staff'])
            .orderBy('id')
            .execute(),
        ]);

        const saved: SavedBreakdown = {
          maintenanceEventId: Number(event.id),
          machineId,
          machineCode: String(machine.code),
          machineTypeName: String(type.name),
          engineHours: machine.engine_hours,
          village: start.village,
          releasedBookingIds,
          waitingFarmers,
          staffPhones: staff.map((row) => String(row.phone)),
        };
        // Queue every required message in the same transaction as the breakdown. A queue failure rolls
        // back the calendar, machine status, released bookings, and all messages together.
        const transactionalOutbox = createOutboxService(createOutboxStore(trx), async () => {});
        await queueMessages(transactionalOutbox, saved);
        return saved;
      });
    },
  };
}
