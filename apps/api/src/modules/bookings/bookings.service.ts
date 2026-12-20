// Creating a booking: the request, its price and, when a slot is given, every machine and operator block, in one
// transaction. If any part fails the whole booking is rolled back, so a half-scheduled job can never exist.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { BookingCreateInput } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';
import { findAvailability, weekLoad } from './availability.service.ts';
import { queueBookingConfirmed } from './notify.ts';

interface Row {
  [column: string]: unknown;
}

export interface BookingResult {
  id: number;
  status: 'queued' | 'scheduled';
  quotedRate: string;
  queuePosition: number | null;
  blocks: { machineId: number; code: string; startsAt: string; endsAt: string; travelMinutes: number }[];
  operatorId: number | null;
}

const HOUR_MS = 3_600_000;

/**
 * Stops a farmer with too many bookings in the queue from adding another. The farmer's row stays locked until the
 * booking is saved, so two requests at once are counted one after the other.
 */
async function assertFewWaiting(trx: Kysely<Database>, farmerId: number, maxWaiting: number): Promise<void> {
  await sql`SELECT 1 FROM farmer WHERE id = ${farmerId} FOR NO KEY UPDATE`.execute(trx);
  const waiting = (
    await sql<Row>`SELECT count(*) AS total FROM booking WHERE farmer_id = ${farmerId} AND status = 'queued'`.execute(
      trx,
    )
  ).rows[0]!;
  if (Number(waiting.total) >= maxWaiting)
    throw new HttpError(
      409,
      `You already have ${maxWaiting} bookings waiting. Call the office to add more`,
      undefined,
      'TOO_MANY_WAITING',
    );
}

/** Creates a booking. `maxWaiting` applies when a farmer books for themselves; the office has no limit. */
export async function createBooking(
  db: Kysely<Database>,
  input: BookingCreateInput,
  actor: { id: number },
  limits: { maxWaiting?: number } = {},
): Promise<BookingResult> {
  return db.transaction().execute(async (trx) => {
    const farmer = (
      await sql<Row>`SELECT id, village_id, farmer_group_id FROM farmer WHERE id = ${input.farmerId}`.execute(
        trx,
      )
    ).rows[0];
    if (!farmer)
      throw new HttpError(
        404,
        'That farmer does not exist',
        { farmerId: 'Choose a farmer from the list' },
        'NOT_FOUND',
      );

    if (limits.maxWaiting !== undefined) await assertFewWaiting(trx, input.farmerId, limits.maxWaiting);

    // Travel is measured to the field, which can be in another village than the farmer's home.
    const field = (
      await sql<Row>`SELECT village_id FROM field WHERE id = ${input.fieldId} AND farmer_id = ${input.farmerId}`.execute(
        trx,
      )
    ).rows[0];
    if (!field)
      throw new HttpError(
        400,
        'That field does not belong to this farmer',
        { fieldId: "Choose one of this farmer's fields" },
        'WRONG_FIELD',
      );

    const service = (
      await sql<Row>`SELECT id, needs_operator FROM rental_service WHERE id = ${input.serviceId}`.execute(trx)
    ).rows[0];
    if (!service)
      throw new HttpError(
        404,
        'That service does not exist',
        { serviceId: 'Choose a service from the list' },
        'NOT_FOUND',
      );

    // The group's own rate wins over the standard rate.
    const rate = (
      await sql<Row>`
        SELECT rate FROM rate_card
        WHERE rental_service_id = ${input.serviceId}
          AND (farmer_group_id IS NULL OR farmer_group_id = ${farmer.farmer_group_id ?? null})
          AND valid_from <= ${input.preferredDate}::date AND (valid_to IS NULL OR valid_to >= ${input.preferredDate}::date)
        ORDER BY farmer_group_id NULLS LAST LIMIT 1`.execute(trx)
    ).rows[0];
    if (!rate)
      throw new HttpError(
        400,
        'No rate is set for that service on that date',
        { preferredDate: 'No rate for this date' },
        'NO_RATE',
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

    const request = input.requestId
      ? await takeRequest(trx, input.requestId, input.farmerId, actor.id)
      : undefined;

    const created = (
      await sql<Row>`
        INSERT INTO booking (booking_request_id, farmer_id, field_id, rental_service_id, season_id, crop, preferred_date, queued_at,
                             quoted_rate, estimated_quantity, created_by)
        VALUES (${input.requestId ?? null}, ${input.farmerId}, ${input.fieldId}, ${input.serviceId}, ${Number(season.id)}, ${input.crop ?? null},
                ${input.preferredDate}::date, COALESCE(${request?.receivedAt ?? null}::timestamptz, now()), ${String(rate.rate)}::numeric, ${input.estimatedQuantity}, ${actor.id})
        RETURNING id`.execute(trx)
    ).rows[0]!;
    const bookingId = Number(created.id);

    const result: BookingResult = {
      id: bookingId,
      status: 'queued',
      quotedRate: String(rate.rate),
      queuePosition: null,
      blocks: [],
      operatorId: null,
    };

    if (input.slot) {
      const placement = await placeBookingInSlot(
        trx,
        {
          id: bookingId,
          serviceId: input.serviceId,
          villageId: Number(field.village_id),
          needsOperator: Boolean(service.needs_operator),
        },
        { startsAt: new Date(input.slot.startsAt), hours: input.slot.hours },
      );
      result.blocks = placement.blocks;
      result.operatorId = placement.operatorId;
      await sql`UPDATE booking SET status = 'scheduled' WHERE id = ${bookingId}`.execute(trx);
      result.status = 'scheduled';
      await queueBookingConfirmed(trx, bookingId);
    } else {
      const position = (
        await sql<Row>`SELECT queue_position FROM booking_queue WHERE booking_id = ${bookingId}`.execute(trx)
      ).rows[0];
      result.queuePosition = position ? Number(position.queue_position) : null;
    }
    return result;
  });
}

/**
 * Claims the request a booking answers and marks it booked. The row is locked, so two staff cannot book the same
 * request twice. The booking keeps the time the farmer first asked, so waiting for a call back costs no place.
 */
async function takeRequest(
  trx: Kysely<Database>,
  requestId: number,
  farmerId: number,
  actorId: number,
): Promise<{ receivedAt: Date }> {
  const request = (
    await sql<Row>`SELECT status, farmer_id, received_at FROM booking_request WHERE id = ${requestId} FOR UPDATE`.execute(
      trx,
    )
  ).rows[0];
  if (!request) throw new HttpError(404, 'That request does not exist', undefined, 'NOT_FOUND');
  if (request.status === 'booked' || request.status === 'declined')
    throw new HttpError(409, 'That request has already been handled', undefined, 'REQUEST_HANDLED');
  if (request.farmer_id !== null && Number(request.farmer_id) !== farmerId) {
    const message = 'That request came from another farmer';
    throw new HttpError(409, message, { farmerId: message }, 'REQUEST_OF_OTHER_FARMER');
  }
  await sql`
    UPDATE booking_request
    SET status = 'booked', farmer_id = ${farmerId}, handled_by = ${actorId}, handled_at = now()
    WHERE id = ${requestId}`.execute(trx);
  return { receivedAt: new Date(request.received_at as string) };
}

export interface Placement {
  blocks: BookingResult['blocks'];
  operatorId: number | null;
}

/**
 * Books one free machine for each type the service needs, and a free operator, for a slot. Runs inside the
 * caller's transaction, so any refusal rolls the whole booking back. The database rules make the final decision.
 */
export async function placeBookingInSlot(
  trx: Kysely<Database>,
  booking: { id: number; serviceId: number; villageId: number; needsOperator: boolean },
  slot: { startsAt: Date; hours: number },
): Promise<Placement> {
  const startsAt = slot.startsAt;
  const endsAt = new Date(startsAt.getTime() + slot.hours * HOUR_MS);
  const availability = await findAvailability(trx, {
    serviceId: booking.serviceId,
    villageId: booking.villageId,
    startsAt,
    hours: slot.hours,
  });
  if (!availability.bookable) {
    throw new HttpError(
      409,
      availability.problems.join('. '),
      { slot: availability.problems.join('. ') },
      'SLOT_NOT_FREE',
    );
  }

  const placement: Placement = { blocks: [], operatorId: null };
  let windowStart = startsAt;
  for (const requirement of availability.requirements) {
    for (const option of requirement.options.slice(0, requirement.quantity)) {
      const blockStart = new Date(startsAt.getTime() - option.travelMinutes * 60_000);
      if (blockStart < windowStart) windowStart = blockStart;
      await sql`
        INSERT INTO machine_schedule (machine_id, kind, booking_id, starts_at, ends_at, travel_minutes)
        VALUES (${option.machineId}, 'job', ${booking.id}, ${blockStart}::timestamptz, ${endsAt}::timestamptz, ${option.travelMinutes})`.execute(
        trx,
      );
      placement.blocks.push({
        machineId: option.machineId,
        code: option.code,
        startsAt: blockStart.toISOString(),
        endsAt: endsAt.toISOString(),
        travelMinutes: option.travelMinutes,
      });
    }
  }

  if (booking.needsOperator) {
    const operator = (
      await sql<Row>`
        SELECT u.id FROM app_user u
        WHERE u.role = 'operator' AND u.is_active
          AND NOT EXISTS (
            SELECT 1 FROM operator_schedule os
            WHERE os.operator_id = u.id AND NOT os.is_cancelled
              AND tstzrange(os.starts_at, os.ends_at, '[)') && tstzrange(${windowStart}::timestamptz, ${endsAt}::timestamptz, '[)'))
        ORDER BY ${weekLoad(startsAt)}, u.id LIMIT 1`.execute(trx)
    ).rows[0];
    if (!operator)
      throw new HttpError(
        409,
        'No operator is free at that time',
        { slot: 'No operator is free at that time' },
        'SLOT_NOT_FREE',
      );
    await sql`
      INSERT INTO operator_schedule (operator_id, kind, booking_id, starts_at, ends_at)
      VALUES (${Number(operator.id)}, 'job', ${booking.id}, ${windowStart}::timestamptz, ${endsAt}::timestamptz)`.execute(
      trx,
    );
    placement.operatorId = Number(operator.id);
  }
  return placement;
}
