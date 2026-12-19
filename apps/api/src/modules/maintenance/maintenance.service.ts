// Workshop rules for machines (PS-19): the service due list. A breakdown is reported through the booking
// engine's POST /machines/:id/breakdown, which moves or queues the jobs it hits.

import type { PageResult, ServiceDueItem, ServiceDueQuery } from '@dharti/shared';
import { createPageResult } from '@dharti/shared';
import type { MaintenanceStore } from './maintenance.queries.ts';

export interface MaintenanceService {
  listServiceDue(query: ServiceDueQuery): Promise<PageResult<ServiceDueItem>>;
}

export function createMaintenanceService(store: MaintenanceStore): MaintenanceService {
  return {
    async listServiceDue(query) {
      const [items, total] = await Promise.all([
        store.listServiceDue(query),
        store.countServiceDue(query.dueOnly),
      ]);
      return createPageResult(items, total, query);
    },
  };
}
