// The fair queue: first asked, first served within a service, unless staff move someone up with a written reason.
// Every move is written to audit_log in the same transaction as the change, so there is never a jump without a record.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { QueueJumpInput } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';

interface Row {
  [column: string]: unknown;
}

export interface QueueEntry {
  bookingId: number;
  serviceId: number;
  serviceName: string;
  position: number;
  farmerId: number;
  farmerName: string;
  villageName: string;
  preferredDate: string;
  queuedAt: string;
  priority: number;
  overrideReason: string | null;
}

export interface QueuePage {
  items: QueueEntry[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
}

export async function listQueue(
  db: Kysely<Database>,
  query: { serviceId?: number | undefined; q?: string | undefined; page: number; pageSize: number },
): Promise<QueuePage> {
  const serviceId = query.serviceId ?? null;
  const search = query.q ?? null;
  const filter = sql`(${serviceId}::int IS NULL OR q.rental_service_id = ${serviceId}::int)
    AND (${search}::text IS NULL OR strpos(lower(f.full_name), lower(${search}::text)) > 0)`;
  const total = Number(
    (
      (
        await sql<Row>`
      SELECT count(*)::int AS n FROM booking_queue q JOIN farmer f ON f.id = q.farmer_id WHERE ${filter}`.execute(
          db,
        )
      ).rows[0] ?? {}
    ).n ?? 0,
  );
  const rows = (
    await sql<Row>`
      SELECT q.booking_id, q.rental_service_id, rs.name AS service_name, q.queue_position, q.farmer_id,
             f.full_name AS farmer_name, v.name AS village_name, q.preferred_date::text AS preferred_date,
             q.queued_at, q.queue_priority, q.queue_override_reason
      FROM booking_queue q
      JOIN rental_service rs ON rs.id = q.rental_service_id
      JOIN farmer f ON f.id = q.farmer_id
      JOIN village v ON v.id = q.village_id
      WHERE ${filter}
      ORDER BY q.rental_service_id, q.queue_position
      LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`.execute(db)
  ).rows;
  const items = rows.map((r) => ({
    bookingId: Number(r.booking_id),
    serviceId: Number(r.rental_service_id),
    serviceName: String(r.service_name),
    position: Number(r.queue_position),
    farmerId: Number(r.farmer_id),
    farmerName: String(r.farmer_name),
    villageName: String(r.village_name),
    preferredDate: String(r.preferred_date),
    queuedAt: new Date(r.queued_at as string).toISOString(),
    priority: Number(r.queue_priority),
    overrideReason: r.queue_override_reason === null ? null : String(r.queue_override_reason),
  }));
  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pages: Math.ceil(total / query.pageSize),
  };
}

export async function jumpQueue(
  db: Kysely<Database>,
  bookingId: number,
  input: QueueJumpInput,
  actor: { id: number },
): Promise<{ bookingId: number; fromPosition: number; toPosition: number; priority: number }> {
  return db.transaction().execute(async (trx) => {
    const booking = (
      await sql<Row>`SELECT id, status, queue_priority FROM booking WHERE id = ${bookingId} FOR UPDATE`.execute(
        trx,
      )
    ).rows[0];
    if (!booking) throw new HttpError(404, 'That booking does not exist', undefined, 'NOT_FOUND');
    if (booking.status !== 'queued')
      throw new HttpError(
        409,
        'Only a booking that is waiting in the queue can be moved up',
        undefined,
        'NOT_QUEUED',
      );
    if (input.priority <= Number(booking.queue_priority)) {
      throw new HttpError(
        409,
        'This booking is already at that priority or higher',
        { priority: 'Choose a higher priority' },
        'ALREADY_PRIORITISED',
      );
    }

    const position = async () =>
      Number(
        (
          (
            await sql<Row>`SELECT queue_position FROM booking_queue WHERE booking_id = ${bookingId}`.execute(
              trx,
            )
          ).rows[0] ?? {}
        ).queue_position,
      );
    const from = await position();

    await sql`
      UPDATE booking SET queue_priority = ${input.priority}, queue_override_reason = ${input.reason}, queue_override_by = ${actor.id}
      WHERE id = ${bookingId}`.execute(trx);
    const to = await position();

    const details = JSON.stringify({
      priority: input.priority,
      reason: input.reason,
      fromPosition: from,
      toPosition: to,
    });
    await sql`
      INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
      VALUES (${actor.id}, 'queue_jump', 'booking', ${bookingId}, ${details}::jsonb)`.execute(trx);

    return { bookingId, fromPosition: from, toPosition: to, priority: input.priority };
  });
}
