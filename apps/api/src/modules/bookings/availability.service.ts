// What is free for a slot: machines of each type the service needs and operators, with the travel time each
// would need to reach the village. The database still has the last word: its rules refuse any double booking,
// so a slot shown as free that is taken a moment later is refused with a clear message when it is booked.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';
import { travelMinutes, type Place } from './travel.ts';

export interface SlotRequest {
  serviceId: number;
  villageId: number;
  startsAt: Date;
  hours: number;
}

export interface MachineOption {
  machineId: number;
  code: string;
  travelMinutes: number;
  /** Engine hours left before service, counting hours already booked; null for machines with no engine. */
  hoursLeft: number | null;
}

export interface OperatorOption {
  operatorId: number;
  fullName: string;
}

export interface Requirement {
  machineType: string;
  machineTypeName: string;
  quantity: number;
  options: MachineOption[];
}

export interface Availability {
  service: { id: number; code: string; name: string; needsOperator: boolean };
  startsAt: string;
  endsAt: string;
  requirements: Requirement[];
  operators: OperatorOption[];
  bookable: boolean;
  problems: string[];
}

interface Row {
  [column: string]: unknown;
}

const HOUR_MS = 3_600_000;

/** Hours already booked for the operator in the week of the slot, so work is spread evenly. */
export const weekLoad = (slotStart: Date) => sql`(
  SELECT coalesce(sum(extract(epoch FROM os.ends_at - os.starts_at)), 0) FROM operator_schedule os
  WHERE os.operator_id = u.id AND os.kind = 'job' AND NOT os.is_cancelled
    AND os.starts_at >= date_trunc('week', ${slotStart}::timestamptz AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
    AND os.starts_at < (date_trunc('week', ${slotStart}::timestamptz AT TIME ZONE 'Asia/Kolkata') + interval '7 days') AT TIME ZONE 'Asia/Kolkata')`;

export async function findAvailability(db: Kysely<Database>, request: SlotRequest): Promise<Availability> {
  const startsAt = request.startsAt;
  const endsAt = new Date(startsAt.getTime() + request.hours * HOUR_MS);

  const service = (
    await sql<Row>`SELECT id, code, name, needs_operator FROM rental_service WHERE id = ${request.serviceId}`.execute(
      db,
    )
  ).rows[0];
  if (!service) throw new HttpError(404, 'That service does not exist', undefined, 'NOT_FOUND');

  const village = (
    await sql<Row>`SELECT latitude::float8 AS latitude, longitude::float8 AS longitude FROM village WHERE id = ${request.villageId}`.execute(
      db,
    )
  ).rows[0];
  if (!village) throw new HttpError(404, 'That village does not exist', undefined, 'NOT_FOUND');
  const destination: Place = { latitude: Number(village.latitude), longitude: Number(village.longitude) };

  const requirementRows = (
    await sql<Row>`
      SELECT mt.id AS type_id, mt.code, mt.name, sr.quantity
      FROM service_requirement sr JOIN machine_type mt ON mt.id = sr.machine_type_id
      WHERE sr.rental_service_id = ${request.serviceId}
      ORDER BY mt.id`.execute(db)
  ).rows;

  const requirements: Requirement[] = [];
  for (const req of requirementRows) {
    // Each candidate machine with the village of the job it finishes last before the slot, if that job ended the same day.
    const candidates = (
      await sql<Row>`
        SELECT m.id, m.code,
               prev.latitude::float8 AS prev_latitude, prev.longitude::float8 AS prev_longitude,
               sb.hours_left::float8 AS hours_left
        FROM machine m
        LEFT JOIN machine_service_budget sb ON sb.machine_id = m.id
        LEFT JOIN LATERAL (
          SELECT v.latitude, v.longitude
          FROM machine_schedule ms
          JOIN booking b ON b.id = ms.booking_id
          JOIN farmer fa ON fa.id = b.farmer_id
          LEFT JOIN field fi ON fi.id = b.field_id
          JOIN village v ON v.id = COALESCE(fi.village_id, fa.village_id)
          WHERE ms.machine_id = m.id AND ms.kind = 'job' AND NOT ms.is_cancelled
            AND ms.ends_at <= ${startsAt}
            AND (ms.ends_at AT TIME ZONE 'Asia/Kolkata')::date = (${startsAt}::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
          ORDER BY ms.ends_at DESC LIMIT 1
        ) prev ON true
        WHERE m.machine_type_id = ${Number(req.type_id)} AND m.status = 'available'
        ORDER BY m.code`.execute(db)
    ).rows;

    const options: MachineOption[] = [];
    for (const m of candidates) {
      const from =
        m.prev_latitude === null || m.prev_latitude === undefined
          ? null
          : { latitude: Number(m.prev_latitude), longitude: Number(m.prev_longitude) };
      const travel = travelMinutes(from, destination);
      const blockStart = new Date(startsAt.getTime() - travel * 60_000);
      const busy = (
        await sql<Row>`
          SELECT 1 FROM machine_schedule
          WHERE machine_id = ${Number(m.id)} AND NOT is_cancelled
            AND tstzrange(starts_at, ends_at, '[)') && tstzrange(${blockStart}::timestamptz, ${endsAt}::timestamptz, '[)')
          LIMIT 1`.execute(db)
      ).rows.length;
      const hoursLeft = m.hours_left === null || m.hours_left === undefined ? null : Number(m.hours_left);
      if (busy || (hoursLeft !== null && hoursLeft < request.hours)) continue;
      options.push({ machineId: Number(m.id), code: String(m.code), travelMinutes: travel, hoursLeft });
    }
    requirements.push({
      machineType: String(req.code),
      machineTypeName: String(req.name),
      quantity: Number(req.quantity),
      options,
    });
  }

  // The operator rides with the machine, so they are needed from the earliest departure of the machines that
  // would be booked (the same window the booking itself uses), not only from the start of the work.
  let departure = startsAt;
  for (const r of requirements) {
    for (const option of r.options.slice(0, r.quantity)) {
      const leaves = new Date(startsAt.getTime() - option.travelMinutes * 60_000);
      if (leaves < departure) departure = leaves;
    }
  }

  let operators: OperatorOption[] = [];
  if (service.needs_operator) {
    operators = (
      await sql<Row>`
        SELECT u.id, u.full_name FROM app_user u
        WHERE u.role = 'operator' AND u.is_active
          AND NOT EXISTS (
            SELECT 1 FROM operator_schedule os
            WHERE os.operator_id = u.id AND NOT os.is_cancelled
              AND tstzrange(os.starts_at, os.ends_at, '[)') && tstzrange(${departure}::timestamptz, ${endsAt}::timestamptz, '[)'))
        ORDER BY ${weekLoad(startsAt)}, u.id`.execute(db)
    ).rows.map((o) => ({ operatorId: Number(o.id), fullName: String(o.full_name) }));
  }

  const problems: string[] = [];
  for (const r of requirements) {
    if (r.options.length < r.quantity)
      problems.push(`No free ${r.machineTypeName.toLowerCase()} at that time`);
  }
  if (service.needs_operator && operators.length === 0) problems.push('No operator is free at that time');

  return {
    service: {
      id: Number(service.id),
      code: String(service.code),
      name: String(service.name),
      needsOperator: Boolean(service.needs_operator),
    },
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    requirements,
    operators,
    bookable: problems.length === 0,
    problems,
  };
}
