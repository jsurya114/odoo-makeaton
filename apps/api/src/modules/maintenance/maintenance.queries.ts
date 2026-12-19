// All SQL for the workshop's service due list.
// The numbers come from the database views (machine_service_due, machine_service_budget); nothing is recounted here.

import { sql, type Kysely } from 'kysely';
import type { ServiceDueItem, ServiceDueQuery } from '@dharti/shared';
import { getOffset } from '@dharti/shared';
import type { Database } from '../../lib/db.ts';

export interface MaintenanceStore {
  listServiceDue(query: ServiceDueQuery): Promise<ServiceDueItem[]>;
  countServiceDue(dueOnly: boolean): Promise<number>;
}

const toServiceDueItem = (row: Record<string, unknown>): ServiceDueItem => ({
  machineId: Number(row.machine_id),
  code: String(row.code),
  machineType: String(row.machine_type),
  status: String(row.status),
  engineHours: String(row.engine_hours),
  serviceIntervalHours: Number(row.service_interval_hours),
  hoursSinceService: String(row.hours_since_service),
  hoursOverdue: String(row.hours_overdue),
  isDue: Boolean(row.is_due),
  plannedHours: String(row.planned_hours),
  hoursLeft: String(row.hours_left),
});

export function createMaintenanceStore(db: Kysely<Database>): MaintenanceStore {
  const serviceDue = (dueOnly: boolean) => {
    let query = db
      .selectFrom('machine_service_due as d')
      .innerJoin('machine_service_budget as sb', 'sb.machine_id', 'd.machine_id')
      .innerJoin('machine as m', 'm.id', 'd.machine_id')
      .innerJoin('machine_type as mt', 'mt.id', 'm.machine_type_id');
    if (dueOnly) query = query.where('d.is_due', '=', true);
    return query;
  };

  return {
    async listServiceDue(query) {
      const rows = await serviceDue(query.dueOnly)
        .select([
          'd.machine_id',
          'd.code',
          'mt.name as machine_type',
          'm.status',
          sql<string>`d.engine_hours::text`.as('engine_hours'),
          'd.service_interval_hours',
          sql<string>`d.hours_since_service::text`.as('hours_since_service'),
          sql<string>`d.hours_overdue::text`.as('hours_overdue'),
          'd.is_due',
          sql<string>`sb.planned_hours::text`.as('planned_hours'),
          sql<string>`sb.hours_left::text`.as('hours_left'),
        ])
        // Most urgent first: the fewest hours left before the service. The code breaks ties.
        .orderBy('sb.hours_left')
        .orderBy('d.code')
        .limit(query.pageSize)
        .offset(getOffset(query))
        .execute();
      return rows.map(toServiceDueItem);
    },

    async countServiceDue(dueOnly) {
      const row = await serviceDue(dueOnly)
        .select((eb) => eb.fn.countAll().as('total'))
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },
  };
}
