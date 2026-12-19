// The booking board's data for one day: every machine and operator block that touches that day (India time).

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import type { Database } from '../../lib/db.ts';

interface Row {
  [column: string]: unknown;
}

export interface DaySchedule {
  date: string;
  machines: { id: number; code: string; type: string; status: string }[];
  machineBlocks: {
    id: number;
    machineId: number;
    kind: string;
    bookingId: number | null;
    farmerName: string | null;
    villageName: string | null;
    startsAt: string;
    endsAt: string;
    travelMinutes: number;
    note: string | null;
  }[];
  operatorBlocks: {
    id: number;
    operatorId: number;
    operatorName: string;
    kind: string;
    bookingId: number | null;
    startsAt: string;
    endsAt: string;
    note: string | null;
  }[];
}

const iso = (value: unknown) => new Date(value as string).toISOString();

export async function getDaySchedule(db: Kysely<Database>, date: string): Promise<DaySchedule> {
  const dayStart = sql`(${date}::date)::timestamp AT TIME ZONE 'Asia/Kolkata'`;
  const dayEnd = sql`((${date}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`;

  const machines = (
    await sql<Row>`
      SELECT m.id, m.code, mt.code AS type, m.status FROM machine m JOIN machine_type mt ON mt.id = m.machine_type_id
      WHERE m.status <> 'retired' ORDER BY mt.id, m.code`.execute(db)
  ).rows;

  const machineBlocks = (
    await sql<Row>`
      SELECT ms.id, ms.machine_id, ms.kind, ms.booking_id, fa.full_name AS farmer_name, v.name AS village_name,
             ms.starts_at, ms.ends_at, ms.travel_minutes, ms.note
      FROM machine_schedule ms
      LEFT JOIN booking b ON b.id = ms.booking_id
      LEFT JOIN farmer fa ON fa.id = b.farmer_id
      LEFT JOIN field fi ON fi.id = b.field_id
      LEFT JOIN village v ON v.id = COALESCE(fi.village_id, fa.village_id)
      WHERE NOT ms.is_cancelled AND ms.starts_at < ${dayEnd} AND ms.ends_at > ${dayStart}
      ORDER BY ms.machine_id, ms.starts_at`.execute(db)
  ).rows;

  const operatorBlocks = (
    await sql<Row>`
      SELECT os.id, os.operator_id, u.full_name AS operator_name, os.kind, os.booking_id, os.starts_at, os.ends_at, os.note
      FROM operator_schedule os JOIN app_user u ON u.id = os.operator_id
      WHERE NOT os.is_cancelled AND os.starts_at < ${dayEnd} AND os.ends_at > ${dayStart}
      ORDER BY u.full_name, os.starts_at`.execute(db)
  ).rows;

  return {
    date,
    machines: machines.map((m) => ({
      id: Number(m.id),
      code: String(m.code),
      type: String(m.type),
      status: String(m.status),
    })),
    machineBlocks: machineBlocks.map((b) => ({
      id: Number(b.id),
      machineId: Number(b.machine_id),
      kind: String(b.kind),
      bookingId: b.booking_id === null ? null : Number(b.booking_id),
      farmerName: b.farmer_name === null ? null : String(b.farmer_name),
      villageName: b.village_name === null ? null : String(b.village_name),
      startsAt: iso(b.starts_at),
      endsAt: iso(b.ends_at),
      travelMinutes: Number(b.travel_minutes),
      note: b.note === null ? null : String(b.note),
    })),
    operatorBlocks: operatorBlocks.map((b) => ({
      id: Number(b.id),
      operatorId: Number(b.operator_id),
      operatorName: String(b.operator_name),
      kind: String(b.kind),
      bookingId: b.booking_id === null ? null : Number(b.booking_id),
      startsAt: iso(b.starts_at),
      endsAt: iso(b.ends_at),
      note: b.note === null ? null : String(b.note),
    })),
  };
}
