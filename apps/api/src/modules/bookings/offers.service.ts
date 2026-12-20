// Offers a freed slot to the farmers waiting for it. A slot is freed when a job is cancelled or moved: its machine
// block is kept as history (is_cancelled), so a cancelled block whose machine is free again is a freed slot.
// For each one the queue of the same service is walked in its fair order (priority, then who asked first), and the
// first farmers who would really fit are suggested: the availability check decides, using the freed machine, an
// operator, the drive to that farmer's field and the machine's hours before service. Nothing is booked here; staff
// choose, and giving the slot is the normal reschedule (which the database still checks and records).

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { SlotOffer, SlotOfferCandidate } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { findAvailability } from './availability.service.ts';

interface Slot {
  machineId: number;
  machineCode: string;
  serviceId: number;
  serviceName: string;
  startsAt: Date;
  endsAt: Date;
}

interface Row {
  [column: string]: unknown;
}

/** How many freed slots are shown, how deep into the queue each is tried, and how many farmers it suggests. */
export const MAX_OFFERED_SLOTS = 8;
const QUEUE_DEPTH = 8;
const MAX_SUGGESTIONS = 3;
const HOUR_MS = 3_600_000;

const istDay = (instant: Date) => new Date(instant.getTime() + 5.5 * HOUR_MS).toISOString().slice(0, 10);

export async function listSlotOffers(db: Kysely<Database>, now: Date = new Date()): Promise<SlotOffer[]> {
  // Cancelled job blocks that are still ahead and whose time is free on that machine now. Work starts after the drive.
  const freed = (
    await sql<Row>`
      SELECT DISTINCT ON (ms.machine_id, work_start, ms.ends_at)
             ms.machine_id, m.code AS machine_code, b.rental_service_id, rs.name AS service_name,
             ms.starts_at + make_interval(mins => ms.travel_minutes) AS work_start, ms.ends_at
      FROM machine_schedule ms
      JOIN machine m ON m.id = ms.machine_id AND m.status = 'available'
      JOIN booking b ON b.id = ms.booking_id
      JOIN rental_service rs ON rs.id = b.rental_service_id
      WHERE ms.kind = 'job' AND ms.is_cancelled
        AND ms.starts_at + make_interval(mins => ms.travel_minutes) > ${now}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM machine_schedule other
          WHERE other.machine_id = ms.machine_id AND NOT other.is_cancelled
            AND tstzrange(other.starts_at, other.ends_at, '[)') && tstzrange(ms.starts_at, ms.ends_at, '[)'))
      ORDER BY ms.machine_id, work_start, ms.ends_at`.execute(db)
  ).rows
    .map((r) => ({
      machineId: Number(r.machine_id),
      machineCode: String(r.machine_code),
      serviceId: Number(r.rental_service_id),
      serviceName: String(r.service_name),
      startsAt: new Date(r.work_start as string),
      endsAt: new Date(r.ends_at as string),
    }))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.machineId - b.machineId)
    // A combined job (tractor and rotavator) frees every machine at once: one slot, shown once with all its codes.
    .reduce<Slot[]>((slots, one) => {
      const same = slots.find(
        (s) =>
          s.serviceId === one.serviceId &&
          s.startsAt.getTime() === one.startsAt.getTime() &&
          s.endsAt.getTime() === one.endsAt.getTime(),
      );
      if (same) same.machineCode = `${same.machineCode} + ${one.machineCode}`;
      else slots.push(one);
      return slots;
    }, [])
    .slice(0, MAX_OFFERED_SLOTS);

  const offers: SlotOffer[] = [];
  for (const slot of freed) {
    const hours = Math.round(((slot.endsAt.getTime() - slot.startsAt.getTime()) / HOUR_MS) * 100) / 100;
    const waiting = (
      await sql<Row>`
        SELECT q.booking_id, q.queue_position, f.full_name, v.name AS village_name, v.id AS village_id,
               q.preferred_date::text AS preferred_date, q.queue_priority, q.queue_override_reason
        FROM booking_queue q
        JOIN booking b ON b.id = q.booking_id
        JOIN farmer f ON f.id = q.farmer_id
        LEFT JOIN field fi ON fi.id = b.field_id
        JOIN village v ON v.id = COALESCE(fi.village_id, f.village_id)
        WHERE q.rental_service_id = ${slot.serviceId}
        ORDER BY q.queue_position
        LIMIT ${QUEUE_DEPTH}`.execute(db)
    ).rows;

    const candidates: SlotOfferCandidate[] = [];
    for (const farmer of waiting) {
      if (candidates.length >= MAX_SUGGESTIONS) break;
      const fit = await findAvailability(db, {
        serviceId: slot.serviceId,
        villageId: Number(farmer.village_id),
        startsAt: slot.startsAt,
        hours,
      });
      // The freed machine itself must be one that can do it, or the suggestion would not use this slot.
      const usesFreedMachine = fit.requirements.some((r) =>
        r.options.some((option) => option.machineId === slot.machineId),
      );
      if (!fit.bookable || !usesFreedMachine) continue;
      candidates.push({
        bookingId: Number(farmer.booking_id),
        position: Number(farmer.queue_position),
        farmerName: String(farmer.full_name),
        villageName: String(farmer.village_name),
        preferredDate: String(farmer.preferred_date),
        priority: Number(farmer.queue_priority),
        overrideReason: farmer.queue_override_reason === null ? null : String(farmer.queue_override_reason),
        sameDay: String(farmer.preferred_date) === istDay(slot.startsAt),
      });
    }
    if (candidates.length === 0) continue;
    offers.push({
      machineId: slot.machineId,
      machineCode: slot.machineCode,
      serviceId: slot.serviceId,
      serviceName: slot.serviceName,
      startsAt: slot.startsAt.toISOString(),
      hours,
      candidates,
    });
  }
  return offers;
}
