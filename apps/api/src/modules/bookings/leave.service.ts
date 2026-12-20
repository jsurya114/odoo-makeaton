// Operator leave. Leave is a block on the operator's calendar, so the database refuses any booking that overlaps it.
// Adding leave over booked jobs is refused with the list of jobs, unless staff ask to hand those jobs to other operators.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { createPageResult, getOffset } from '@dharti/shared';
import type { LeaveInput, ListQuery, OperatorItem, PageResult } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';
import { HttpError } from '../../lib/http-error.ts';
import { weekLoad } from './availability.service.ts';
import { queueBookingConfirmed } from './notify.ts';

interface Row {
  [column: string]: unknown;
}

/** Operators who still work here, by name, for the leave form. */
export async function listOperators(
  db: Kysely<Database>,
  query: ListQuery,
): Promise<PageResult<OperatorItem>> {
  const search = query.q ?? null;
  const filter = sql`role = 'operator' AND is_active
    AND (${search}::text IS NULL OR strpos(lower(full_name), lower(${search}::text)) > 0)`;
  const [rows, count] = await Promise.all([
    sql<Row>`SELECT id, full_name, phone FROM app_user WHERE ${filter}
             ORDER BY full_name, id LIMIT ${query.pageSize} OFFSET ${getOffset(query)}`.execute(db),
    sql<Row>`SELECT count(*) AS total FROM app_user WHERE ${filter}`.execute(db),
  ]);
  const items = rows.rows.map((row) => ({
    id: Number(row.id),
    fullName: String(row.full_name),
    phone: String(row.phone),
  }));
  return createPageResult(items, Number(count.rows[0]!.total), query);
}

export async function addLeave(
  db: Kysely<Database>,
  operatorId: number,
  input: LeaveInput,
  actor: { id: number },
) {
  return db.transaction().execute(async (trx) => {
    const operator = (
      await sql<Row>`SELECT id, full_name FROM app_user WHERE id = ${operatorId} AND role = 'operator' AND is_active FOR UPDATE`.execute(
        trx,
      )
    ).rows[0];
    if (!operator) throw new HttpError(404, 'That operator does not exist', undefined, 'NOT_FOUND');

    const affected = (
      await sql<Row>`
        SELECT id, booking_id, starts_at, ends_at FROM operator_schedule
        WHERE operator_id = ${operatorId} AND kind = 'job' AND NOT is_cancelled
          AND tstzrange(starts_at, ends_at, '[)') && tstzrange(${input.from}::timestamptz, ${input.to}::timestamptz, '[)')
        ORDER BY starts_at`.execute(trx)
    ).rows;

    const reassigned: { bookingId: number; toOperatorId: number }[] = [];
    if (affected.length > 0) {
      const ids = affected.map((r) => `#${Number(r.booking_id)}`).join(', ');
      if (!input.reassign) {
        throw new HttpError(
          409,
          `${String(operator.full_name)} has jobs in that time (bookings ${ids}). Move them first, or ask to hand them to other operators`,
          undefined,
          'OPERATOR_HAS_JOBS',
        );
      }
      for (const block of affected) {
        const other = (
          await sql<Row>`
            SELECT u.id FROM app_user u
            WHERE u.role = 'operator' AND u.is_active AND u.id <> ${operatorId}
              AND NOT EXISTS (
                SELECT 1 FROM operator_schedule os
                WHERE os.operator_id = u.id AND NOT os.is_cancelled
                  AND tstzrange(os.starts_at, os.ends_at, '[)') && tstzrange(${block.starts_at as string}::timestamptz, ${block.ends_at as string}::timestamptz, '[)'))
            ORDER BY ${weekLoad(new Date(block.starts_at as string))}, u.id LIMIT 1`.execute(trx)
        ).rows[0];
        if (!other) {
          throw new HttpError(
            409,
            `No other operator is free for booking #${Number(block.booking_id)}, so the leave was not saved`,
            undefined,
            'NO_REPLACEMENT_OPERATOR',
          );
        }
        await sql`UPDATE operator_schedule SET operator_id = ${Number(other.id)} WHERE id = ${Number(block.id)}`.execute(
          trx,
        );
        reassigned.push({ bookingId: Number(block.booking_id), toOperatorId: Number(other.id) });
        // The farmer's text names the operator and their phone, so they must hear about the new one.
        await queueBookingConfirmed(trx, Number(block.booking_id));
      }
    }

    const leave = (
      await sql<Row>`
        INSERT INTO operator_schedule (operator_id, kind, starts_at, ends_at, note)
        VALUES (${operatorId}, 'leave', ${input.from}::timestamptz, ${input.to}::timestamptz, ${input.note ?? null}) RETURNING id`.execute(
        trx,
      )
    ).rows[0]!;
    await sql`
      INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
      VALUES (${actor.id}, 'operator_leave', 'app_user', ${operatorId}, ${JSON.stringify({ from: input.from, to: input.to, note: input.note ?? null, reassigned })}::jsonb)`.execute(
      trx,
    );
    return { leaveId: Number(leave.id), operatorId, reassigned };
  });
}
