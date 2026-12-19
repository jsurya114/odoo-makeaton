// All SQL for the operator's day and job cards. An operator's jobs come from the operator_job view, so this
// module never reads the booking, schedule or farmer tables. Meters, areas and amounts leave SQL as exact text.

import { sql, type Kysely } from 'kysely';
import type { JobCardItem, JobListQuery, JobStage, OperatorJob } from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import { withTransaction, type Database } from '../../lib/db.ts';
import { moneyText, numberText } from '../../lib/sql.ts';

export interface JobFilter {
  operatorId?: number | undefined;
  date?: string | undefined;
}
type PageParameters = Pick<JobListQuery, 'page' | 'pageSize'>;

/** What starting a job can come to: a new card, or the reason there is none. */
export type StartResult =
  | { outcome: 'started'; id: number }
  | { outcome: 'not_assigned' }
  | { outcome: 'already_started' }
  /** The offline id was already used for a different job or operator. */
  | { outcome: 'uuid_taken' };

export interface NewJobCard {
  bookingId: number;
  operatorId: number;
  startedAt: Date;
  hourMeterStart: string;
  /** Set when the phone started the job offline. The same id again returns the card it already made. */
  clientUuid?: string;
}

export interface JobCardFinish {
  endedAt: Date;
  hourMeterEnd: string;
  downtimeMinutes: number;
  downtimeReason: string | null;
  areaCoveredAcres: string;
}

/** A job card with the operator who owns it, which the service needs to check who may touch it. */
export type OwnedJobCard = JobCardItem & { photoPath: string | null };

/** Everything the job-cards service needs from the database. Tests replace it with a fake. */
export interface JobCardsStore {
  listJobs(filter: JobFilter, page: PageParameters): Promise<OperatorJob[]>;
  countJobs(filter: JobFilter): Promise<number>;
  /**
   * Starts a job in one transaction: locks the booking, checks that the operator still holds a live assignment
   * for it (a cancel or reassignment that committed first is seen), and only then inserts the card.
   */
  startCard(card: NewJobCard): Promise<StartResult>;
  findCard(id: number): Promise<OwnedJobCard | undefined>;
  /** Only an open, unconfirmed card can be finished. Returns false otherwise. */
  finishCard(id: number, finish: JobCardFinish): Promise<boolean>;
  /** Only an unconfirmed card can change its photo. Returns false otherwise. */
  setPhotoPath(id: number, photoPath: string): Promise<boolean>;
  confirmCard(id: number): Promise<boolean>;
  disputeCard(id: number, note: string): Promise<boolean>;
}

const IST_TODAY = sql`(now() AT TIME ZONE 'Asia/Kolkata')::date`;

function stageOf(row: Record<string, unknown>): JobStage {
  if (row.job_card_id === null) return 'not_started';
  if (row.job_confirmed_at) return 'confirmed';
  return row.job_ended_at ? 'finished' : 'working';
}

const toJob = (row: Record<string, unknown>): OperatorJob => ({
  bookingId: Number(row.booking_id),
  operatorId: Number(row.operator_id),
  startsAt: new Date(row.starts_at as string).toISOString(),
  endsAt: new Date(row.ends_at as string).toISOString(),
  farmerName: String(row.farmer_name),
  farmerPhone: String(row.farmer_phone),
  fieldLabel: String(row.field_label),
  areaAcres: String(row.area_acres),
  villageName: String(row.village_name),
  villageNameHi: (row.village_name_hi as string | null) ?? null,
  serviceName: String(row.service_name),
  serviceNameHi: (row.service_name_hi as string | null) ?? null,
  billingUnit: row.billing_unit as OperatorJob['billingUnit'],
  machineId: Number(row.machine_id),
  machineCode: String(row.machine_code),
  machineEngineHours: String(row.machine_engine_hours),
  jobCardId: row.job_card_id === null ? null : Number(row.job_card_id),
  hourMeterStart: (row.hour_meter_start as string | null) ?? null,
  stage: stageOf(row),
});

const isoOrNull = (value: unknown): string | null => (value ? new Date(value as string).toISOString() : null);

export function createJobCardsStore(db: Kysely<Database>): JobCardsStore {
  const jobsWhere = ({ operatorId, date }: JobFilter) => ({
    operator: operatorId,
    // The business day is the IST day of the job's start, whatever time zone the server runs in.
    day: date ? sql`${date}::date` : IST_TODAY,
  });

  return {
    async listJobs(filter, page) {
      const { operator, day } = jobsWhere(filter);
      const rows = await db
        .selectFrom('operator_job')
        // The start reading travels with the day, so a phone that saved the day can finish a started job offline.
        .leftJoin('job_card as jc', 'jc.id', 'operator_job.job_card_id')
        .select([
          'operator_job.operator_id',
          'operator_job.booking_id',
          'operator_job.starts_at',
          'operator_job.ends_at',
          'operator_job.farmer_name',
          'operator_job.farmer_phone',
          'operator_job.field_label',
          numberText('operator_job.area_acres', 'area_acres'),
          'operator_job.village_name',
          'operator_job.village_name_hi',
          'operator_job.service_name',
          'operator_job.service_name_hi',
          'operator_job.billing_unit',
          'operator_job.machine_id',
          'operator_job.machine_code',
          numberText('operator_job.machine_engine_hours', 'machine_engine_hours'),
          'operator_job.job_card_id',
          'operator_job.job_ended_at',
          'operator_job.job_confirmed_at',
          numberText<string | null>('jc.hour_meter_start', 'hour_meter_start'),
        ])
        .where(sql<boolean>`(operator_job.starts_at AT TIME ZONE 'Asia/Kolkata')::date = ${day}`)
        .$call((qb) => (operator === undefined ? qb : qb.where('operator_job.operator_id', '=', operator)))
        .orderBy('operator_job.starts_at')
        .orderBy('operator_job.booking_id')
        .limit(page.pageSize)
        .offset(getOffset(page))
        .execute();
      return rows.map(toJob);
    },

    async countJobs(filter) {
      const { operator, day } = jobsWhere(filter);
      const row = await db
        .selectFrom('operator_job')
        .select((eb) => eb.fn.countAll().as('total'))
        .where(sql<boolean>`(starts_at AT TIME ZONE 'Asia/Kolkata')::date = ${day}`)
        .$call((qb) => (operator === undefined ? qb : qb.where('operator_id', '=', operator)))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async findCard(id) {
      const row = await db
        .selectFrom('job_card as jc')
        .innerJoin('machine as m', 'm.id', 'jc.machine_id')
        .innerJoin('booking as b', 'b.id', 'jc.booking_id')
        .innerJoin('rental_service as rs', 'rs.id', 'b.rental_service_id')
        .leftJoin('job_card_billable as bill', 'bill.job_card_id', 'jc.id')
        .select([
          'jc.id',
          'jc.booking_id',
          'jc.machine_id',
          'm.code as machine_code',
          'jc.operator_id',
          'jc.started_at',
          'jc.ended_at',
          numberText('jc.hour_meter_start', 'hour_meter_start'),
          numberText<string | null>('jc.hour_meter_end', 'hour_meter_end'),
          'jc.downtime_minutes',
          'jc.downtime_reason',
          numberText<string | null>('jc.area_covered_acres', 'area_covered_acres'),
          'jc.finished_field_photo_path',
          'jc.farmer_confirmed_at',
          'jc.farmer_dispute_note',
          numberText<string | null>('bill.billable_quantity', 'billable_quantity'),
          'rs.billing_unit',
          moneyText('b.quoted_rate', 'quoted_rate'),
        ])
        .where('jc.id', '=', id)
        .executeTakeFirst();
      if (!row) return undefined;
      return {
        id: Number(row.id),
        bookingId: Number(row.booking_id),
        machineId: Number(row.machine_id),
        machineCode: row.machine_code,
        operatorId: Number(row.operator_id),
        startedAt: new Date(row.started_at).toISOString(),
        endedAt: isoOrNull(row.ended_at),
        hourMeterStart: String(row.hour_meter_start),
        hourMeterEnd: row.hour_meter_end ?? null,
        downtimeMinutes: Number(row.downtime_minutes),
        downtimeReason: row.downtime_reason,
        areaCoveredAcres: row.area_covered_acres ?? null,
        hasPhoto: row.finished_field_photo_path !== null,
        farmerConfirmedAt: isoOrNull(row.farmer_confirmed_at),
        farmerDisputeNote: row.farmer_dispute_note,
        billableQuantity: row.billable_quantity ?? null,
        billingUnit: row.billing_unit as JobCardItem['billingUnit'],
        quotedRate: String(row.quoted_rate),
        photoPath: row.finished_field_photo_path,
      };
    },

    startCard(card) {
      return withTransaction(db, async (trx): Promise<StartResult> => {
        // Scheduling changes lock the same booking row, so this waits for a concurrent cancel or reschedule.
        await sql`SELECT id FROM booking WHERE id = ${card.bookingId} FOR UPDATE`.execute(trx);
        // A phone that lost its signal sends the same start again. The booking is locked, so two copies of it
        // arrive one after the other, and the second one finds the first one's card and returns it.
        if (card.clientUuid) {
          const same = await trx
            .selectFrom('job_card')
            .select(['id', 'booking_id', 'operator_id'])
            .where('client_uuid', '=', card.clientUuid)
            .executeTakeFirst();
          if (same)
            return Number(same.booking_id) === card.bookingId && Number(same.operator_id) === card.operatorId
              ? { outcome: 'started', id: Number(same.id) }
              : { outcome: 'uuid_taken' };
        }
        const job = await trx
          .selectFrom('operator_job')
          .select(['machine_id', 'job_card_id'])
          .where('booking_id', '=', card.bookingId)
          .where('operator_id', '=', card.operatorId)
          .executeTakeFirst();
        if (!job) return { outcome: 'not_assigned' };
        if (job.job_card_id !== null) return { outcome: 'already_started' };
        const row = await trx
          .insertInto('job_card')
          .values({
            booking_id: card.bookingId,
            machine_id: job.machine_id,
            operator_id: card.operatorId,
            started_at: card.startedAt.toISOString(),
            hour_meter_start: card.hourMeterStart,
            ...(card.clientUuid ? { client_uuid: card.clientUuid } : {}),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        return { outcome: 'started', id: Number(row.id) };
      });
    },

    async finishCard(id, finish) {
      const row = await db
        .updateTable('job_card')
        .set({
          ended_at: finish.endedAt.toISOString(),
          hour_meter_end: finish.hourMeterEnd,
          downtime_minutes: finish.downtimeMinutes,
          downtime_reason: finish.downtimeReason,
          area_covered_acres: finish.areaCoveredAcres,
        })
        .where('id', '=', id)
        .where('ended_at', 'is', null)
        .where('farmer_confirmed_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },

    async setPhotoPath(id, photoPath) {
      const row = await db
        .updateTable('job_card')
        .set({ finished_field_photo_path: photoPath })
        .where('id', '=', id)
        .where('farmer_confirmed_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },

    async confirmCard(id) {
      const row = await db
        .updateTable('job_card')
        .set({ farmer_confirmed_at: sql`now()` })
        .where('id', '=', id)
        .where('farmer_confirmed_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },

    async disputeCard(id, note) {
      const row = await db
        .updateTable('job_card')
        .set({ farmer_dispute_note: note, farmer_disputed_at: sql`now()` })
        .where('id', '=', id)
        .where('farmer_confirmed_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },
  };
}
