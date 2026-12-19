// All SQL for the owner dashboard. Money and hours come from machine_profit_between (migration 0007) and
// dues_by_village; nothing is added up here. Dates are calendar days in India, taken from the database clock.

import { sql, type Kysely } from 'kysely';
import type { DashboardMachine, SeasonOption, VillageDues } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';

/** The days a query covers, both included. */
export interface DayRange {
  from: string;
  until: string;
}

export interface PeriodTotals {
  income: string;
  runningCost: string;
  profit: string;
  bookedHours: string;
  jobs: number;
  machines: number;
  idleMachines: number;
}

export interface DuesTotals {
  amountOwed: string;
  farmersOwing: number;
  villagesOwing: number;
}

export interface DashboardStore {
  /** Today and the first of the last 7 days, in India. */
  today(): Promise<{ today: string; weekStart: string }>;
  /** A season by id, or without an id the season running today (the latest one that has started). */
  findSeason(id?: number): Promise<SeasonOption | undefined>;
  listSeasons(limit: number): Promise<SeasonOption[]>;
  totals(range: DayRange): Promise<PeriodTotals>;
  dues(): Promise<DuesTotals>;
  listMachines(
    range: DayRange,
    idleOnly: boolean,
    limit: number,
    offset: number,
  ): Promise<DashboardMachine[]>;
  countMachines(range: DayRange, idleOnly: boolean): Promise<number>;
  listVillageDues(limit: number, offset: number): Promise<VillageDues[]>;
  countVillageDues(): Promise<number>;
}

const TODAY = sql`(now() AT TIME ZONE 'Asia/Kolkata')::date`;

// Idle: no job on the calendar and no meter hours recorded. A retired machine is not expected to work.
const IDLE = sql`p.jobs = 0 AND p.hours_worked = 0 AND m.status <> 'retired'`;

const profitIn = (range: DayRange) =>
  sql`machine_profit_between(${range.from}::date, ${range.until}::date) p`;

const toSeason = (row: Record<string, unknown>): SeasonOption => ({
  id: Number(row.id),
  name: String(row.name),
  startsOn: String(row.starts_on),
  endsOn: String(row.ends_on),
});

const SEASON_COLUMNS = sql`id, name, starts_on::text AS starts_on, ends_on::text AS ends_on`;

export function createDashboardStore(db: Kysely<Database>): DashboardStore {
  return {
    async today() {
      const { rows } = await sql<{ today: string; week_start: string }>`
        SELECT ${TODAY}::text AS today, (${TODAY} - 6)::text AS week_start`.execute(db);
      return { today: rows[0]!.today, weekStart: rows[0]!.week_start };
    },

    async findSeason(id) {
      const { rows } = await (
        id === undefined
          ? sql<Record<string, unknown>>`
            SELECT ${SEASON_COLUMNS} FROM season WHERE starts_on <= ${TODAY} ORDER BY starts_on DESC LIMIT 1`
          : sql<Record<string, unknown>>`SELECT ${SEASON_COLUMNS} FROM season WHERE id = ${id}`
      ).execute(db);
      return rows[0] ? toSeason(rows[0]) : undefined;
    },

    async listSeasons(limit) {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT ${SEASON_COLUMNS} FROM season WHERE starts_on <= ${TODAY}
        ORDER BY starts_on DESC LIMIT ${limit}`.execute(db);
      return rows.map(toSeason);
    },

    async totals(range) {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT sum(p.income)::text AS income,
               sum(p.diesel_cost + p.repair_cost + p.other_cost)::text AS running_cost,
               sum(p.profit)::text AS profit,
               sum(p.booked_hours)::text AS booked_hours,
               sum(p.jobs)::int AS jobs,
               count(*) FILTER (WHERE m.status <> 'retired')::int AS machines,
               count(*) FILTER (WHERE ${IDLE})::int AS idle_machines
        FROM ${profitIn(range)}
        JOIN machine m ON m.id = p.machine_id`.execute(db);
      const row = rows[0]!;
      return {
        income: String(row.income ?? '0'),
        runningCost: String(row.running_cost ?? '0'),
        profit: String(row.profit ?? '0'),
        bookedHours: String(row.booked_hours ?? '0'),
        jobs: Number(row.jobs ?? 0),
        machines: Number(row.machines),
        idleMachines: Number(row.idle_machines),
      };
    },

    async dues() {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT coalesce(sum(amount_owed), 0)::text AS amount_owed,
               coalesce(sum(farmers_owing), 0)::int AS farmers_owing,
               count(*) FILTER (WHERE amount_owed > 0)::int AS villages_owing
        FROM dues_by_village`.execute(db);
      const row = rows[0]!;
      return {
        amountOwed: String(row.amount_owed),
        farmersOwing: Number(row.farmers_owing),
        villagesOwing: Number(row.villages_owing),
      };
    },

    async listMachines(range, idleOnly, limit, offset) {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT p.machine_id, p.code, mt.name AS machine_type, m.status,
               p.income::text, p.diesel_cost::text, p.repair_cost::text, p.other_cost::text, p.profit::text,
               p.hours_worked::text, p.booked_hours::text, p.jobs
        FROM ${profitIn(range)}
        JOIN machine m ON m.id = p.machine_id
        JOIN machine_type mt ON mt.id = m.machine_type_id
        WHERE ${idleOnly ? IDLE : sql`true`}
        -- The machines that earned most first; the code breaks ties so pages never overlap.
        ORDER BY p.profit DESC, p.code
        LIMIT ${limit} OFFSET ${offset}`.execute(db);
      return rows.map((row) => ({
        id: Number(row.machine_id),
        code: String(row.code),
        machineType: String(row.machine_type),
        status: String(row.status),
        income: String(row.income),
        dieselCost: String(row.diesel_cost),
        repairCost: String(row.repair_cost),
        otherCost: String(row.other_cost),
        profit: String(row.profit),
        hoursWorked: String(row.hours_worked),
        bookedHours: String(row.booked_hours),
        jobs: Number(row.jobs),
      }));
    },

    async countMachines(range, idleOnly) {
      const { rows } = await sql<{ total: number }>`
        SELECT count(*)::int AS total
        FROM ${profitIn(range)}
        JOIN machine m ON m.id = p.machine_id
        WHERE ${idleOnly ? IDLE : sql`true`}`.execute(db);
      return Number(rows[0]!.total);
    },

    async listVillageDues(limit, offset) {
      const { rows } = await sql<Record<string, unknown>>`
        SELECT d.village_id, d.village_name, v.name_hi, d.farmers_owing::int, d.amount_owed::text
        FROM dues_by_village d
        JOIN village v ON v.id = d.village_id
        WHERE d.amount_owed > 0
        ORDER BY d.amount_owed DESC, d.village_name
        LIMIT ${limit} OFFSET ${offset}`.execute(db);
      return rows.map((row) => ({
        id: Number(row.village_id),
        name: String(row.village_name),
        nameHi: row.name_hi === null ? null : String(row.name_hi),
        farmersOwing: Number(row.farmers_owing),
        amountOwed: String(row.amount_owed),
      }));
    },

    async countVillageDues() {
      const { rows } = await sql<{ total: number }>`
        SELECT count(*)::int AS total FROM dues_by_village WHERE amount_owed > 0`.execute(db);
      return Number(rows[0]!.total);
    },
  };
}
