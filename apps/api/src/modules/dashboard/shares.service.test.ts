// Proves the share-link rules without a database: a link shows only its own report, for the season running today,
// and an unknown, revoked or expired link gets one 404.

import { describe, expect, it, vi } from 'vitest';
import type { SharedReport } from '@dharti/shared';
import type { DashboardService } from './dashboard.service.ts';
import type { SharesStore } from './shares.queries.ts';
import { createSharesService } from './shares.service.ts';

const TOKEN = '6f1c2d3e-0000-4000-8000-000000000001';
const page = { items: [], total: 0, page: 1, pageSize: 20, pages: 0 };

function build(report: SharedReport | undefined) {
  const store = {
    findActive: vi.fn(async () => (report ? { report, expiresAt: '2027-01-01T00:00:00.000Z' } : undefined)),
    revoke: vi.fn(async () => false),
  } as unknown as SharesStore;
  const dashboard: DashboardService = {
    summary: vi.fn(async () => ({ income: '100.00' }) as never),
    machines: vi.fn(async () => page),
    villageDues: vi.fn(async () => page),
  };
  return { service: createSharesService(store, dashboard), dashboard };
}

describe('view', () => {
  it('shows the season totals for the owner summary', async () => {
    const { service, dashboard } = build('owner_summary');
    expect(await service.view(TOKEN)).toMatchObject({
      report: 'owner_summary',
      summary: { income: '100.00' },
    });
    expect(dashboard.summary).toHaveBeenCalledWith({ period: 'season' });
  });

  it('leaves the totals out of a single-table report', async () => {
    const { service, dashboard } = build('dues_by_village');
    expect((await service.view(TOKEN)).summary).toBeNull();
    expect(dashboard.summary).not.toHaveBeenCalled();
  });

  it('answers 404 for a link that no longer works', async () => {
    await expect(build(undefined).service.view(TOKEN)).rejects.toMatchObject({
      status: 404,
      code: 'LINK_NOT_FOUND',
    });
  });
});

describe('tables', () => {
  it('serves only the table the report shows', async () => {
    const { service, dashboard } = build('machine_profit');
    await service.machines(TOKEN, { page: 1, pageSize: 20 });
    expect(dashboard.machines).toHaveBeenCalledWith({
      period: 'season',
      page: 1,
      pageSize: 20,
      idleOnly: false,
    });
    await expect(service.dues(TOKEN, { page: 1, pageSize: 20 })).rejects.toMatchObject({ status: 404 });
    expect(dashboard.villageDues).not.toHaveBeenCalled();
  });
});

describe('revoke', () => {
  it('answers 404 for a link that does not exist', async () => {
    await expect(build('owner_summary').service.revoke(TOKEN, 1)).rejects.toMatchObject({ status: 404 });
  });
});
