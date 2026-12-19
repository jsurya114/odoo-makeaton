// Proves the service due list is returned as a page with its total. The store is a fake.

import { describe, expect, it, vi } from 'vitest';
import type { MaintenanceStore } from './maintenance.queries.ts';
import { createMaintenanceService } from './maintenance.service.ts';

describe('listServiceDue', () => {
  it('returns a page with its total', async () => {
    const store: MaintenanceStore = {
      listServiceDue: vi.fn(async () => []),
      countServiceDue: vi.fn(async () => 12),
    };
    const page = await createMaintenanceService(store).listServiceDue({
      page: 1,
      pageSize: 5,
      dueOnly: true,
    });
    expect(page).toMatchObject({ total: 12, pages: 3, page: 1, pageSize: 5 });
    expect(store.countServiceDue).toHaveBeenCalledWith(true);
  });
});
