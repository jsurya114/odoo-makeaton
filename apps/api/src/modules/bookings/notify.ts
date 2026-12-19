// Queues a text message for a farmer in the outbox from a stored template. The outbox is sent later (issue #12), so a
// slow or failing SMS service can never stop a booking change. A dedupe key makes the same message queue only once.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../lib/db.ts';

interface Row {
  [column: string]: unknown;
}

export function renderTemplate(body: string, values: Record<string, string>): string {
  return body.replace(/\{([a-z_]+)\}/g, (whole, key: string) => values[key] ?? whole);
}

const dateText = (d: Date) =>
  d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
const timeText = (d: Date) =>
  d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
export const whenText = (d: Date) => `${dateText(d)}, ${timeText(d)}`;

export async function queueMessage(
  trx: Kysely<Database>,
  message: { farmerId: number; templateCode: string; values: Record<string, string>; dedupeKey: string },
): Promise<boolean> {
  const farmer = (
    await sql<Row>`SELECT full_name, phone, preferred_language FROM farmer WHERE id = ${message.farmerId}`.execute(
      trx,
    )
  ).rows[0];
  if (!farmer) return false;
  const template = (
    await sql<Row>`SELECT body FROM message_template WHERE code = ${message.templateCode} AND language = ${String(farmer.preferred_language)}::language_code`.execute(
      trx,
    )
  ).rows[0];
  if (!template) return false;
  const body = renderTemplate(String(template.body), {
    farmer_name: String(farmer.full_name),
    ...message.values,
  });
  const inserted = await sql<Row>`
    INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key)
    VALUES ('sms', ${String(farmer.phone)}, ${message.templateCode}, ${String(farmer.preferred_language)}::language_code, ${body}, ${message.dedupeKey})
    ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`.execute(trx);
  return inserted.rows.length > 0;
}

/**
 * Alerts every active owner and staff member that a machine broke down (PS-21), in English, the office's language.
 * The place is the village of the machine's last job that day, or the yard. One message per person and breakdown.
 */
export async function queueBreakdownAlert(
  trx: Kysely<Database>,
  alert: {
    eventId: number;
    machineId: number;
    machineCode: string;
    from: Date;
    description: string;
    engineHours: number;
  },
): Promise<number> {
  const template = (
    await sql<Row>`SELECT body FROM message_template WHERE code = 'breakdown_alert' AND language = 'en'`.execute(
      trx,
    )
  ).rows[0];
  if (!template) return 0;
  const place = (
    await sql<Row>`
      SELECT v.name FROM machine_schedule ms
      JOIN booking b ON b.id = ms.booking_id
      JOIN field f ON f.id = b.field_id
      JOIN village v ON v.id = f.village_id
      WHERE ms.machine_id = ${alert.machineId} AND ms.kind = 'job' AND NOT ms.is_cancelled
        AND ms.starts_at <= ${alert.from}::timestamptz
        AND (ms.starts_at AT TIME ZONE 'Asia/Kolkata')::date = (${alert.from}::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
      ORDER BY ms.starts_at DESC LIMIT 1`.execute(trx)
  ).rows[0];
  const body = renderTemplate(String(template.body), {
    machine_name: alert.machineCode,
    village_name: place ? String(place.name) : 'the yard',
    description: alert.description,
    engine_hours: String(alert.engineHours),
  });
  const inserted = await sql<Row>`
    INSERT INTO notification_outbox (channel, to_phone, template_code, language, body, dedupe_key)
    SELECT 'sms', u.phone, 'breakdown_alert', 'en', ${body}, ${`breakdown:${alert.eventId}:alert:`} || u.phone
    FROM app_user u
    WHERE u.is_active AND u.role IN ('owner', 'staff')
    ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`.execute(trx);
  return inserted.rows.length;
}

/** The booking_confirmed message with everything the farmer needs: when, where, and who is coming. */
export async function queueBookingConfirmed(trx: Kysely<Database>, bookingId: number): Promise<void> {
  const row = (
    await sql<Row>`
      SELECT b.farmer_id, rs.name AS service_name, fi.label AS field_label, fi.area_acres::text AS acres,
             (SELECT min(starts_at + make_interval(mins => travel_minutes::int)) FROM machine_schedule WHERE booking_id = b.id AND NOT is_cancelled AND kind = 'job') AS first_start,
             u.id AS operator_id, u.full_name AS operator_name, u.phone AS operator_phone
      FROM booking b
      JOIN rental_service rs ON rs.id = b.rental_service_id
      LEFT JOIN field fi ON fi.id = b.field_id
      LEFT JOIN operator_schedule os ON os.booking_id = b.id AND NOT os.is_cancelled
      LEFT JOIN app_user u ON u.id = os.operator_id
      WHERE b.id = ${bookingId} LIMIT 1`.execute(trx)
  ).rows[0];
  if (!row) return;
  const start = new Date(row.first_start as string);
  await queueMessage(trx, {
    farmerId: Number(row.farmer_id),
    templateCode: 'booking_confirmed',
    // The operator is part of the key, so a new operator for the same slot is told again.
    dedupeKey: `booking_confirmed:${bookingId}:${start.toISOString()}:${String(row.operator_id ?? 'none')}`,
    values: {
      service_name: String(row.service_name),
      date: dateText(start),
      time: timeText(start),
      field_label: String(row.field_label ?? ''),
      acres: String(row.acres ?? ''),
      operator_name: String(row.operator_name ?? 'to be told'),
      operator_phone: String(row.operator_phone ?? ''),
    },
  });
}
