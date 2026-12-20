// Changing a booking after it was made: cancel it, or move it to another slot. Both keep the history: the old blocks
// are marked cancelled (never deleted) and the reason is written to audit_log. A reschedule queues a new
// booking_confirmed SMS for the farmer; a cancel queues none, because staff phone the farmer with the reason.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { BookingUpdateInput, CancelInput, RescheduleInput } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';
import { placeBookingInSlot, type BookingResult } from './bookings.service.ts';
import { queueBookingConfirmed } from './notify.ts';

interface Row {
  [column: string]: unknown;
}

async function lockBooking(trx: Kysely<Database>, bookingId: number) {
  const booking = (
    await sql<Row>`
      SELECT b.id, b.status, b.rental_service_id, b.farmer_id, COALESCE(fi.village_id, fa.village_id) AS village_id, rs.needs_operator,
             EXISTS (SELECT 1 FROM job_card jc WHERE jc.booking_id = b.id) AS has_job_card
      FROM booking b JOIN farmer fa ON fa.id = b.farmer_id LEFT JOIN field fi ON fi.id = b.field_id JOIN rental_service rs ON rs.id = b.rental_service_id
      WHERE b.id = ${bookingId} FOR UPDATE OF b`.execute(trx)
  ).rows[0];
  if (!booking) throw new HttpError(404, 'That booking does not exist', undefined, 'NOT_FOUND');
  return booking;
}

async function audit(
  trx: Kysely<Database>,
  actorId: number,
  action: string,
  bookingId: number,
  details: object,
) {
  await sql`
    INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
    VALUES (${actorId}, ${action}, 'booking', ${bookingId}, ${JSON.stringify(details)}::jsonb)`.execute(trx);
}

export async function cancelBooking(
  db: Kysely<Database>,
  bookingId: number,
  input: CancelInput,
  actor: { id: number },
) {
  return db.transaction().execute(async (trx) => {
    const booking = await lockBooking(trx, bookingId);
    if (booking.status === 'cancelled')
      throw new HttpError(409, 'That booking is already cancelled', undefined, 'ALREADY_CANCELLED');
    if (booking.status === 'in_progress' || booking.status === 'completed' || booking.has_job_card) {
      throw new HttpError(
        409,
        'The job has started, so it cannot be cancelled. Close the job card instead',
        undefined,
        'JOB_STARTED',
      );
    }
    // The database frees every machine and operator block of a cancelled booking.
    await sql`UPDATE booking SET status = 'cancelled', cancel_reason = ${input.reason} WHERE id = ${bookingId}`.execute(
      trx,
    );
    await audit(trx, actor.id, 'booking_cancelled', bookingId, {
      reason: input.reason,
      previousStatus: booking.status,
    });
    return { bookingId, status: 'cancelled' as const };
  });
}

/**
 * Corrects what the farmer asked for (the day they want the work, the crop, the hours or acres). It does not touch the
 * slot, the machine or the queue place, so a booking that is already scheduled keeps its slot. Once the job has
 * started the details belong to the job card and the bill, so they are closed.
 */
export async function updateBooking(
  db: Kysely<Database>,
  bookingId: number,
  input: BookingUpdateInput,
  actor: { id: number },
) {
  return db.transaction().execute(async (trx) => {
    const booking = await lockBooking(trx, bookingId);
    if (booking.status === 'cancelled')
      throw new HttpError(409, 'That booking is cancelled', undefined, 'ALREADY_CANCELLED');
    if (booking.status !== 'queued' && booking.status !== 'scheduled')
      throw new HttpError(
        409,
        'The job has started, so its details can no longer be changed',
        undefined,
        'JOB_STARTED',
      );
    // A new day must fall inside a season, as when the booking was made, and the booking moves to that season. The
    // agreed rate stays: staff re-quote by making a new booking. A booking with a slot is moved with reschedule, so
    // its day and its slot cannot disagree.
    let seasonId: number | null = null;
    if (input.preferredDate !== undefined) {
      if (booking.status === 'scheduled')
        throw new HttpError(
          409,
          'This booking has a slot. Move the job to change its day',
          { preferredDate: 'Move the job to change its day' },
          'USE_RESCHEDULE',
        );
      const season = (
        await sql<Row>`SELECT id FROM season WHERE ${input.preferredDate}::date BETWEEN starts_on AND ends_on`.execute(
          trx,
        )
      ).rows[0];
      if (!season)
        throw new HttpError(
          400,
          'That date is outside every season',
          { preferredDate: 'Choose a date inside a season' },
          'NO_SEASON',
        );
      seasonId = Number(season.id);
    }
    await sql`
      UPDATE booking SET
        season_id = COALESCE(${seasonId}::bigint, season_id),
        preferred_date = COALESCE(${input.preferredDate ?? null}::date, preferred_date),
        crop = COALESCE(${input.crop ?? null}::crop, crop),
        estimated_quantity = COALESCE(${input.estimatedQuantity ?? null}::numeric, estimated_quantity)
      WHERE id = ${bookingId}`.execute(trx);
    await audit(trx, actor.id, 'booking_edited', bookingId, {
      changed: Object.entries(input)
        .filter(([, value]) => value !== undefined)
        .map(([name]) => name),
    });
    return { bookingId, status: String(booking.status) };
  });
}

export async function rescheduleBooking(
  db: Kysely<Database>,
  bookingId: number,
  input: RescheduleInput,
  actor: { id: number },
): Promise<Pick<BookingResult, 'id' | 'status' | 'blocks' | 'operatorId'>> {
  return db.transaction().execute(async (trx) => {
    const booking = await lockBooking(trx, bookingId);
    if (booking.status !== 'scheduled' && booking.status !== 'queued') {
      throw new HttpError(
        409,
        booking.status === 'cancelled'
          ? 'That booking is cancelled'
          : 'The job has started, so it cannot be moved',
        undefined,
        'JOB_STARTED',
      );
    }
    if (booking.has_job_card)
      throw new HttpError(409, 'The job has started, so it cannot be moved', undefined, 'JOB_STARTED');

    // Free the old blocks first so the booking's own slot does not count against the new one. If the new slot is
    // refused the whole transaction rolls back and the old blocks are untouched.
    await sql`UPDATE machine_schedule SET is_cancelled = true WHERE booking_id = ${bookingId} AND kind = 'job' AND NOT is_cancelled`.execute(
      trx,
    );
    await sql`UPDATE operator_schedule SET is_cancelled = true WHERE booking_id = ${bookingId} AND kind = 'job' AND NOT is_cancelled`.execute(
      trx,
    );

    const placement = await placeBookingInSlot(
      trx,
      {
        id: bookingId,
        serviceId: Number(booking.rental_service_id),
        villageId: Number(booking.village_id),
        needsOperator: Boolean(booking.needs_operator),
      },
      { startsAt: new Date(input.slot.startsAt), hours: input.slot.hours },
    );
    await sql`UPDATE booking SET status = 'scheduled' WHERE id = ${bookingId}`.execute(trx);
    await audit(trx, actor.id, 'booking_rescheduled', bookingId, {
      reason: input.reason ?? null,
      previousStatus: booking.status,
      slot: input.slot,
    });
    await queueBookingConfirmed(trx, bookingId);
    return {
      id: bookingId,
      status: 'scheduled' as const,
      blocks: placement.blocks,
      operatorId: placement.operatorId,
    };
  });
}
