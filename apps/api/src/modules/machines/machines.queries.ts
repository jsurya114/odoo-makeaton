// All SQL for the machinery module: the fleet list, adding and editing a machine, and recording a service.
// The hours before a service come from the machine_service_due and machine_service_budget views, which read the
// machine's own interval first and its machine type's second (migration 0009); nothing is recalculated here.

import { sql, type Kysely } from 'kysely';
import type { MachineItem, MachineListQuery, MachineTypeItem, MachineUpdateInput } from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import { withTransaction, type Database } from '../../lib/db.ts';
import { containsPattern } from '../../lib/search.ts';

type ListFilters = Pick<MachineListQuery, 'q' | 'machineTypeId' | 'status'>;

/** A new machine, with every default already chosen by the service. */
export interface NewMachine {
  code: string;
  machineTypeId: number;
  makeModel: string | null;
  purchasedOn: string | null;
  purchaseCost: string | null;
  engineHours: string;
  lastServiceEngineHours: string;
  serviceIntervalHours: number | null;
}

export type ServiceRecordResult =
  { outcome: 'recorded' } | { outcome: 'not_found' } | { outcome: 'no_engine' } | { outcome: 'retired' };

export interface MachinesStore {
  listTypes(): Promise<MachineTypeItem[]>;
  findType(id: number): Promise<MachineTypeItem | undefined>;
  list(query: MachineListQuery): Promise<MachineItem[]>;
  count(filters: ListFilters): Promise<number>;
  find(id: number): Promise<MachineItem | undefined>;
  /** Adds a machine and returns its id. A code already in use is refused by the database (machine_code_key). */
  create(machine: NewMachine): Promise<number>;
  /** Changes only the fields given. Returns false when the machine does not exist. */
  update(id: number, changes: MachineUpdateInput): Promise<boolean>;
  /**
   * Records a service that has just been done: a service block on the machine's calendar for the hour before,
   * and a finished scheduled service at `engineHours` (the meter now when null), which moves the machine's
   * last service up to that reading. One transaction, so a refusal leaves nothing behind.
   */
  recordService(
    id: number,
    service: { engineHours: string | null; note: string | null },
    reportedBy: number,
  ): Promise<ServiceRecordResult>;
}

const toType = (row: Record<string, unknown>): MachineTypeItem => ({
  id: Number(row.id),
  code: String(row.code),
  name: String(row.name),
  hasEngine: Boolean(row.has_engine),
  serviceIntervalHours: row.service_interval_hours === null ? null : Number(row.service_interval_hours),
});

const toItem = (row: Record<string, unknown>): MachineItem => {
  const hasEngine = Boolean(row.has_engine);
  return {
    id: Number(row.id),
    code: String(row.code),
    machineTypeId: Number(row.machine_type_id),
    machineType: String(row.machine_type),
    hasEngine,
    makeModel: (row.make_model as string | null) ?? null,
    purchasedOn: (row.purchased_on as string | null) ?? null,
    purchaseCost: (row.purchase_cost as string | null) ?? null,
    status: row.status as MachineItem['status'],
    engineHours: hasEngine ? String(row.engine_hours) : null,
    serviceIntervalHours: row.service_interval_hours === null ? null : Number(row.service_interval_hours),
    hasOwnInterval: row.own_interval_hours !== null,
    hoursSinceService: hasEngine ? String(row.hours_since_service) : null,
    hoursLeft: row.hours_left === null ? null : String(row.hours_left),
    isDue: row.is_due === true,
  };
};

export function createMachinesStore(db: Kysely<Database>): MachinesStore {
  // One place builds the filter, so the page of rows and its count always agree.
  const filtered = ({ q, machineTypeId, status }: ListFilters) =>
    db
      .selectFrom('machine as m')
      .innerJoin('machine_type as mt', 'mt.id', 'm.machine_type_id')
      .$if(machineTypeId !== undefined, (qb) => qb.where('m.machine_type_id', '=', machineTypeId!))
      .$if(status !== undefined, (qb) => qb.where('m.status', '=', status!))
      .$if(q !== undefined, (qb) => {
        const pattern = containsPattern(q!);
        return qb.where((eb) =>
          eb.or([eb('m.code', 'ilike', pattern), eb(sql`coalesce(m.make_model, '')`, 'ilike', pattern)]),
        );
      });

  const withDetails = (filters: ListFilters) =>
    filtered(filters)
      .leftJoin('machine_service_due as d', 'd.machine_id', 'm.id')
      .leftJoin('machine_service_budget as sb', 'sb.machine_id', 'm.id')
      .select([
        'm.id',
        'm.code',
        'm.machine_type_id',
        'mt.name as machine_type',
        'mt.has_engine',
        'm.make_model',
        sql<string | null>`m.purchased_on::text`.as('purchased_on'),
        sql<string | null>`m.purchase_cost::text`.as('purchase_cost'),
        'm.status',
        sql<string>`m.engine_hours::text`.as('engine_hours'),
        sql<number | null>`coalesce(m.service_interval_hours, mt.service_interval_hours)`.as(
          'service_interval_hours',
        ),
        'm.service_interval_hours as own_interval_hours',
        sql<string>`(m.engine_hours - m.last_service_engine_hours)::text`.as('hours_since_service'),
        sql<string | null>`sb.hours_left::text`.as('hours_left'),
        'd.is_due',
      ]);

  return {
    async listTypes() {
      const rows = await db
        .selectFrom('machine_type')
        .select(['id', 'code', 'name', 'has_engine', 'service_interval_hours'])
        .orderBy('name')
        .execute();
      return rows.map(toType);
    },

    async findType(id) {
      const row = await db
        .selectFrom('machine_type')
        .select(['id', 'code', 'name', 'has_engine', 'service_interval_hours'])
        .where('id', '=', id)
        .executeTakeFirst();
      return row ? toType(row) : undefined;
    },

    async list(query) {
      const rows = await withDetails(query)
        // Machines that need attention first, then by code.
        .orderBy(sql`coalesce(d.is_due, false)`, 'desc')
        .orderBy('m.code')
        .limit(query.pageSize)
        .offset(getOffset(query))
        .execute();
      return rows.map(toItem);
    },

    async count(filters) {
      const row = await filtered(filters)
        .select((eb) => eb.fn.countAll().as('total'))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    async find(id) {
      const row = await withDetails({}).where('m.id', '=', id).executeTakeFirst();
      return row ? toItem(row) : undefined;
    },

    async create(machine) {
      const row = await db
        .insertInto('machine')
        .values({
          code: machine.code,
          machine_type_id: machine.machineTypeId,
          make_model: machine.makeModel,
          purchased_on: machine.purchasedOn,
          purchase_cost: machine.purchaseCost,
          engine_hours: machine.engineHours,
          last_service_engine_hours: machine.lastServiceEngineHours,
          service_interval_hours: machine.serviceIntervalHours,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return Number(row.id);
    },

    async update(id, changes) {
      const values: Record<string, unknown> = {};
      if (changes.makeModel !== undefined) values.make_model = changes.makeModel;
      if (changes.purchasedOn !== undefined) values.purchased_on = changes.purchasedOn;
      if (changes.purchaseCost !== undefined) values.purchase_cost = changes.purchaseCost;
      if (changes.serviceIntervalHours !== undefined)
        values.service_interval_hours = changes.serviceIntervalHours;
      if (Object.keys(values).length === 0) {
        const row = await db.selectFrom('machine').select('id').where('id', '=', id).executeTakeFirst();
        return row !== undefined;
      }
      const row = await db
        .updateTable('machine')
        .set(values)
        .where('id', '=', id)
        .returning('id')
        .executeTakeFirst();
      return row !== undefined;
    },

    recordService(id, service, reportedBy) {
      return withTransaction(db, async (trx): Promise<ServiceRecordResult> => {
        const machine = await trx
          .selectFrom('machine as m')
          .innerJoin('machine_type as mt', 'mt.id', 'm.machine_type_id')
          .select(['m.status', 'mt.has_engine', sql<string>`m.engine_hours::text`.as('engine_hours')])
          .where('m.id', '=', id)
          .forUpdate()
          .executeTakeFirst();
        if (!machine) return { outcome: 'not_found' };
        if (!machine.has_engine) return { outcome: 'no_engine' };
        if (machine.status === 'retired') return { outcome: 'retired' };

        // The database wants the service on the machine's calendar (service_needs_calendar_block). The work is
        // already done, so the block is the hour just before now; it does not hold the machine from bookings.
        const note = service.note ?? 'Scheduled service';
        await trx
          .insertInto('machine_schedule')
          .values({
            machine_id: id,
            kind: 'service',
            starts_at: sql`now() - interval '1 hour'`,
            ends_at: sql`now()`,
            note,
          })
          .execute();
        await trx
          .insertInto('maintenance_event')
          .values({
            machine_id: id,
            kind: 'scheduled_service',
            reported_at: sql`now() - interval '30 minutes'`,
            resolved_at: sql`now()`,
            reported_by: reportedBy,
            engine_hours: service.engineHours ?? machine.engine_hours,
            description: note,
          })
          .execute();
        return { outcome: 'recorded' };
      });
    },
  };
}
