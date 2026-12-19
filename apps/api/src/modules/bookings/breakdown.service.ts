// A machine breaks down. Its calendar is blocked for the repair, and every booked job in that time is moved to a free
// machine of the same type for the same hours, with the farmer told by SMS. A job with no replacement goes back in the
// queue (keeping the time the farmer first asked) and is listed so staff can call the farmer. The owner and staff get
// a breakdown alert in the outbox, in the same transaction, so a failed report never leaves an alert behind.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { BreakdownInput } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';
import { queueBreakdownAlert, queueMessage, whenText } from './notify.ts';

interface Row {
  [column: string]: unknown;
}

export interface BreakdownResult {
  maintenanceEventId: number;
  machine: string;
  from: string;
  to: string;
  moved: { bookingId: number; toMachine: string }[];
  backInQueue: { bookingId: number; farmerName: string; farmerPhone: string }[];
  /** Owner and staff alerted in the outbox. */
  alerted: number;
}

const HOUR_MS = 3_600_000;

export async function reportBreakdown(
  db: Kysely<Database>,
  machineId: number,
  input: BreakdownInput,
  actor: { id: number },
): Promise<BreakdownResult> {
  return db.transaction().execute(async (trx) => {
    const machine = (
      await sql<Row>`SELECT id, code, machine_type_id, engine_hours::float8 AS engine_hours FROM machine WHERE id = ${machineId} FOR UPDATE`.execute(
        trx,
      )
    ).rows[0];
    if (!machine) throw new HttpError(404, 'That machine does not exist', undefined, 'NOT_FOUND');

    const from = input.startsAt ? new Date(input.startsAt) : new Date();
    const to = new Date(from.getTime() + input.hours * HOUR_MS);

    const inProgress = (
      await sql<Row>`
        SELECT ms.booking_id FROM machine_schedule ms JOIN booking b ON b.id = ms.booking_id
        WHERE ms.machine_id = ${machineId} AND ms.kind = 'job' AND NOT ms.is_cancelled AND b.status = 'in_progress'
          AND tstzrange(ms.starts_at, ms.ends_at, '[)') && tstzrange(${from}::timestamptz, ${to}::timestamptz, '[)')`.execute(
        trx,
      )
    ).rows;
    if (inProgress.length > 0) {
      throw new HttpError(
        409,
        `${String(machine.code)} is in the middle of a job (booking #${Number(inProgress[0]!.booking_id)}). Close the job card first`,
        undefined,
        'JOB_IN_PROGRESS',
      );
    }

    const event = (
      await sql<Row>`
        INSERT INTO maintenance_event (machine_id, kind, reported_by, engine_hours, description)
        VALUES (${machineId}, 'breakdown', ${actor.id}, ${Number(machine.engine_hours)}, ${input.description}) RETURNING id`.execute(
        trx,
      )
    ).rows[0]!;
    const eventId = Number(event.id);

    const affected = (
      await sql<Row>`
        SELECT ms.id, ms.booking_id, ms.starts_at, ms.ends_at, ms.travel_minutes, b.farmer_id
        FROM machine_schedule ms JOIN booking b ON b.id = ms.booking_id
        WHERE ms.machine_id = ${machineId} AND ms.kind = 'job' AND NOT ms.is_cancelled
          -- Only work that has not started: a finished or running job, or one with a job card, is never moved.
          AND b.status = 'scheduled' AND NOT EXISTS (SELECT 1 FROM job_card jc WHERE jc.booking_id = b.id)
          AND tstzrange(ms.starts_at, ms.ends_at, '[)') && tstzrange(${from}::timestamptz, ${to}::timestamptz, '[)')
        ORDER BY ms.starts_at`.execute(trx)
    ).rows;

    const result: BreakdownResult = {
      maintenanceEventId: eventId,
      machine: String(machine.code),
      from: from.toISOString(),
      to: to.toISOString(),
      moved: [],
      backInQueue: [],
      alerted: 0,
    };

    for (const block of affected) {
      const candidates = (
        await sql<Row>`
          SELECT m.id, m.code FROM machine m
          WHERE m.machine_type_id = ${Number(machine.machine_type_id)} AND m.id <> ${machineId} AND m.status = 'available'
            AND NOT EXISTS (
              SELECT 1 FROM machine_schedule o
              WHERE o.machine_id = m.id AND NOT o.is_cancelled
                AND tstzrange(o.starts_at, o.ends_at, '[)') && tstzrange(${block.starts_at as string}::timestamptz, ${block.ends_at as string}::timestamptz, '[)'))
          ORDER BY m.code`.execute(trx)
      ).rows;

      let movedTo: string | null = null;
      for (const candidate of candidates) {
        // A refused move (for example the machine would pass its service) must not abort the whole report.
        await sql`SAVEPOINT try_replacement`.execute(trx);
        try {
          await sql`UPDATE machine_schedule SET machine_id = ${Number(candidate.id)} WHERE id = ${Number(block.id)}`.execute(
            trx,
          );
          await sql`RELEASE SAVEPOINT try_replacement`.execute(trx);
          movedTo = String(candidate.code);
          break;
        } catch {
          await sql`ROLLBACK TO SAVEPOINT try_replacement`.execute(trx);
        }
      }

      const bookingId = Number(block.booking_id);
      const workStart = new Date(
        new Date(block.starts_at as string).getTime() + Number(block.travel_minutes) * 60_000,
      );
      if (movedTo) {
        result.moved.push({ bookingId, toMachine: movedTo });
        await queueMessage(trx, {
          farmerId: Number(block.farmer_id),
          templateCode: 'breakdown_delay',
          dedupeKey: `breakdown:${eventId}:${bookingId}`,
          values: { machine_name: String(machine.code), new_time: whenText(workStart) },
        });
      } else {
        // No replacement: free the whole booking and put it back in the queue where it was.
        await sql`UPDATE machine_schedule SET is_cancelled = true WHERE booking_id = ${bookingId} AND kind = 'job' AND NOT is_cancelled`.execute(
          trx,
        );
        await sql`UPDATE operator_schedule SET is_cancelled = true WHERE booking_id = ${bookingId} AND kind = 'job' AND NOT is_cancelled`.execute(
          trx,
        );
        await sql`UPDATE booking SET status = 'queued' WHERE id = ${bookingId}`.execute(trx);
        const farmer = (
          await sql<Row>`SELECT full_name, phone FROM farmer WHERE id = ${Number(block.farmer_id)}`.execute(
            trx,
          )
        ).rows[0]!;
        result.backInQueue.push({
          bookingId,
          farmerName: String(farmer.full_name),
          farmerPhone: String(farmer.phone),
        });
      }
    }

    // The machine's own calendar is clear now, so the breakdown block can go in.
    await sql`
      INSERT INTO machine_schedule (machine_id, kind, starts_at, ends_at, note)
      VALUES (${machineId}, 'breakdown', ${from}::timestamptz, ${to}::timestamptz, ${input.description})`.execute(
      trx,
    );
    result.alerted = await queueBreakdownAlert(trx, {
      eventId,
      machineId,
      machineCode: String(machine.code),
      from,
      description: input.description,
      engineHours: Number(machine.engine_hours),
    });
    await sql`
      INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
      VALUES (${actor.id}, 'machine_breakdown', 'machine', ${machineId}, ${JSON.stringify({ maintenanceEventId: eventId, from, to, moved: result.moved, backInQueue: result.backInQueue.map((b) => b.bookingId) })}::jsonb)`.execute(
      trx,
    );
    return result;
  });
}
