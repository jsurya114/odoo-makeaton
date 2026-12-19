// All SQL for the operator's day and job cards. An operator's jobs come from the operator_job view, so this
// module never reads the booking, schedule or farmer tables. Meters, areas and amounts leave SQL as exact text.

import { sql, type Kysely, type Transaction } from 'kysely';
import type {
  JobCardItem,
  JobCardPhotoItem,
  JobListQuery,
  JobStage,
  OperatorJob,
  UserRole,
} from '@dharti/shared';
import { MAX_JOB_PHOTOS, getOffset } from '@dharti/shared';
import { withTransaction, type Database } from '../../lib/db.ts';
import { moneyText, numberText } from '../../lib/sql.ts';

export interface JobFilter {
  operatorId?: number | undefined;
  date?: string | undefined;
}
/** Who is acting: the signed-in user (the same shape the service uses). */
type Actor = { id: number; role: UserRole };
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
export type OwnedJobCard = JobCardItem;

export type AddPhotoResult =
  { outcome: 'added'; photo: JobCardPhotoItem } | { outcome: 'confirmed' } | { outcome: 'limit' };

export type RemovePhotoResult =
  | { outcome: 'removed'; photoPath: string }
  | { outcome: 'confirmed' }
  | { outcome: 'disputed' }
  | { outcome: 'not_found' };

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
  /**
   * Adds a photo in one transaction: locks the card, refuses a confirmed card or one that already has
   * MAX_JOB_PHOTOS, and makes the first photo the card's evidence (the database needs it to confirm).
   */
  addPhoto(photo: { jobCardId: number; photoPath: string; uploadedBy: number }): Promise<AddPhotoResult>;
  listPhotos(jobCardId: number, page: PageParameters): Promise<JobCardPhotoItem[]>;
  countPhotos(jobCardId: number): Promise<number>;
  /** The stored path of one photo of this card, or undefined when the card has no such photo. */
  findPhotoPath(jobCardId: number, photoId: number): Promise<string | undefined>;
  /**
   * Removes one photo in one transaction: locks the card, refuses a confirmed or disputed one (the farmer has
   * seen that evidence, or is arguing about it), and points the card's evidence at its next photo, or at none. Writes the audit row too.
   * The stored file is the caller's to delete once this has committed.
   */
  removePhoto(photo: { jobCardId: number; photoId: number; actor: Actor }): Promise<RemovePhotoResult>;
  /** `actor` is who pressed the button: the operator beside the farmer, or the office for them. */
  confirmCard(id: number, actor: Actor): Promise<boolean>;
  disputeCard(id: number, note: string, actor: Actor): Promise<boolean>;
}

/** Writes who confirmed or disputed a job card, and whether it was the operator or the office. */
async function writeAudit(
  trx: Transaction<Database>,
  actor: Actor,
  action: string,
  jobCardId: number,
  details: Record<string, string>,
): Promise<void> {
  await trx
    .insertInto('audit_log')
    .values({
      actor_id: actor.id,
      action,
      entity: 'job_card',
      entity_id: jobCardId,
      details: JSON.stringify({ ...details, role: actor.role }),
    })
    .execute();
}

/** The booking follows its job, so every screen and the breakdown rules see whether work is running or done. */
async function moveBooking(
  trx: Transaction<Database>,
  bookingId: number | string,
  status: 'in_progress' | 'completed',
): Promise<void> {
  await trx.updateTable('booking').set({ status }).where('id', '=', bookingId).execute();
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
          'b.farmer_id',
          sql<number>`(SELECT count(*) FROM job_card_photo p WHERE p.job_card_id = jc.id)`.as('photo_count'),
          sql<number | null>`(
            SELECT il.invoice_id FROM invoice_line il JOIN invoice i ON i.id = il.invoice_id
            WHERE il.job_card_id = jc.id AND NOT i.is_void LIMIT 1
          )`.as('invoice_id'),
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
        photoCount: Number(row.photo_count),
        farmerId: Number(row.farmer_id),
        invoiceId: row.invoice_id === null ? null : Number(row.invoice_id),
        farmerConfirmedAt: isoOrNull(row.farmer_confirmed_at),
        farmerDisputeNote: row.farmer_dispute_note,
        billableQuantity: row.billable_quantity ?? null,
        billingUnit: row.billing_unit as JobCardItem['billingUnit'],
        quotedRate: String(row.quoted_rate),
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
        await moveBooking(trx, card.bookingId, 'in_progress');
        return { outcome: 'started', id: Number(row.id) };
      });
    },

    finishCard(id, finish) {
      return withTransaction(db, async (trx) => {
        const row = await trx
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
          .returning('booking_id')
          .executeTakeFirst();
        if (!row) return false;
        await moveBooking(trx, row.booking_id, 'completed');
        return true;
      });
    },

    addPhoto({ jobCardId, photoPath, uploadedBy }) {
      return withTransaction(db, async (trx): Promise<AddPhotoResult> => {
        const card = await trx
          .selectFrom('job_card')
          .select(['farmer_confirmed_at', 'finished_field_photo_path'])
          .where('id', '=', jobCardId)
          .forUpdate()
          .executeTakeFirst();
        if (!card || card.farmer_confirmed_at) return { outcome: 'confirmed' };
        const count = await trx
          .selectFrom('job_card_photo')
          .select((eb) => eb.fn.countAll().as('total'))
          .where('job_card_id', '=', jobCardId)
          .executeTakeFirstOrThrow();
        if (Number(count.total) >= MAX_JOB_PHOTOS) return { outcome: 'limit' };
        const row = await trx
          .insertInto('job_card_photo')
          .values({ job_card_id: jobCardId, photo_path: photoPath, uploaded_by: uploadedBy })
          .returning(['id', 'taken_at'])
          .executeTakeFirstOrThrow();
        if (card.finished_field_photo_path === null)
          await trx
            .updateTable('job_card')
            .set({ finished_field_photo_path: photoPath })
            .where('id', '=', jobCardId)
            .execute();
        return {
          outcome: 'added',
          photo: { id: Number(row.id), jobCardId, takenAt: new Date(row.taken_at).toISOString() },
        };
      });
    },

    async listPhotos(jobCardId, page) {
      const rows = await db
        .selectFrom('job_card_photo')
        .select(['id', 'taken_at'])
        .where('job_card_id', '=', jobCardId)
        .orderBy('id')
        .limit(page.pageSize)
        .offset(getOffset(page))
        .execute();
      return rows.map((row: { id: string; taken_at: string }) => ({
        id: Number(row.id),
        jobCardId,
        takenAt: new Date(row.taken_at).toISOString(),
      }));
    },

    async countPhotos(jobCardId) {
      const row = await db
        .selectFrom('job_card_photo')
        .select((eb) => eb.fn.countAll().as('total'))
        .where('job_card_id', '=', jobCardId)
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async findPhotoPath(jobCardId, photoId) {
      const row = await db
        .selectFrom('job_card_photo')
        .select('photo_path')
        .where('job_card_id', '=', jobCardId)
        .where('id', '=', photoId)
        .executeTakeFirst();
      return row?.photo_path;
    },

    removePhoto({ jobCardId, photoId, actor }) {
      return withTransaction(db, async (trx): Promise<RemovePhotoResult> => {
        const card = await trx
          .selectFrom('job_card')
          .select(['farmer_confirmed_at', 'farmer_dispute_note'])
          .where('id', '=', jobCardId)
          .forUpdate()
          .executeTakeFirst();
        if (!card) return { outcome: 'not_found' };
        if (card.farmer_confirmed_at) return { outcome: 'confirmed' };
        // A dispute is about this evidence: it stays as it was for the office to judge.
        if (card.farmer_dispute_note !== null) return { outcome: 'disputed' };
        const removed = await trx
          .deleteFrom('job_card_photo')
          .where('job_card_id', '=', jobCardId)
          .where('id', '=', photoId)
          .returning('photo_path')
          .executeTakeFirst();
        if (!removed) return { outcome: 'not_found' };
        // The card's evidence is its first photo; take the next one, or none when this was the last.
        const next = await trx
          .selectFrom('job_card_photo')
          .select('photo_path')
          .where('job_card_id', '=', jobCardId)
          .orderBy('id')
          .limit(1)
          .executeTakeFirst();
        await trx
          .updateTable('job_card')
          .set({ finished_field_photo_path: next?.photo_path ?? null })
          .where('id', '=', jobCardId)
          .execute();
        await writeAudit(trx, actor, 'job_photo_removed', jobCardId, { photoId: String(photoId) });
        return { outcome: 'removed', photoPath: removed.photo_path };
      });
    },

    // The office can confirm or dispute for the farmer, so who did it is written in the same transaction.
    confirmCard(id, actor) {
      return withTransaction(db, async (trx) => {
        const row = await trx
          .updateTable('job_card')
          .set({ farmer_confirmed_at: sql`now()` })
          .where('id', '=', id)
          .where('farmer_confirmed_at', 'is', null)
          .returning('id')
          .executeTakeFirst();
        if (!row) return false;
        await writeAudit(trx, actor, 'job_confirmed', id, {});
        return true;
      });
    },

    disputeCard(id, note, actor) {
      return withTransaction(db, async (trx) => {
        const row = await trx
          .updateTable('job_card')
          // A phone clock may end the job a few minutes ahead of ours; the dispute must not come before the end.
          .set({ farmer_dispute_note: note, farmer_disputed_at: sql`greatest(now(), ended_at)` })
          .where('id', '=', id)
          .where('farmer_confirmed_at', 'is', null)
          .returning('id')
          .executeTakeFirst();
        if (!row) return false;
        await writeAudit(trx, actor, 'job_disputed', id, { note });
        return true;
      });
    },
  };
}
