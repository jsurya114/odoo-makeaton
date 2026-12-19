// Proves which days each period covers, that an unknown season is refused, and that lists come back as pages.
// The store is a fake; the SQL is checked in db/checks/check_constraints.sql and against the demo data.

import { describe, expect, it, vi } from 'vitest';
import type { SeasonOption } from '@dharti/shared';
import type { DashboardStore, PeriodTotals } from './dashboard.queries.ts';
import { SEASON_CHOICES, createDashboardService } from './dashboard.service.ts';

const rabi: SeasonOption = { id: 2, name: 'Rabi 2026-27', startsOn: '2026-11-01', endsOn: '2027-04-30' };
const totals: PeriodTotals = {
  income: '462540.00',
  runningCost: '316542.50',
  profit: '145997.50',
  bookedHours: '1051.4',
  jobs: 320,
  machines: 25,
  idleMachines: 4,
};

function fakeStore(overrides: Partial<DashboardStore> = {}): DashboardStore {
  return {
    today: vi.fn(async () => ({ today: '2026-12-19', weekStart: '2026-12-13' })),
    findSeason: vi.fn(async (id?: number) => (id === undefined || id === 2 ? rabi : undefined)),
    listSeasons: vi.fn(async () => [rabi]),
    totals: vi.fn(async () => totals),
    dues: vi.fn(async () => ({ amountOwed: '544372.00', farmersOwing: 300, villagesOwing: 40 })),
    listMachines: vi.fn(async () => []),
    countMachines: vi.fn(async () => 25),
    listVillageDues: vi.fn(async () => []),
    countVillageDues: vi.fn(async () => 40),
    ...overrides,
  };
}

describe('summary', () => {
  it('covers only today for today', async () => {
    const store = fakeStore();
    const summary = await createDashboardService(store).summary({ period: 'today' });
    expect(summary.range).toEqual({ period: 'today', from: '2026-12-19', until: '2026-12-19', season: null });
    expect(store.totals).toHaveBeenCalledWith(summary.range);
  });

  it('covers the last 7 days, today included, for week', async () => {
    const summary = await createDashboardService(fakeStore()).summary({ period: 'week' });
    expect(summary.range).toMatchObject({ from: '2026-12-13', until: '2026-12-19' });
  });

  it('covers the whole season running today, and lists seasons for the picker', async () => {
    const store = fakeStore();
    const summary = await createDashboardService(store).summary({ period: 'season' });
    expect(summary.range).toEqual({
      period: 'season',
      from: '2026-11-01',
      until: '2027-04-30',
      season: rabi,
    });
    expect(store.listSeasons).toHaveBeenCalledWith(SEASON_CHOICES);
    expect(summary).toMatchObject({ profit: '145997.50', idleMachines: 4, amountOwed: '544372.00' });
  });

  it('refuses a season that does not exist', async () => {
    await expect(
      createDashboardService(fakeStore()).summary({ period: 'season', seasonId: 99 }),
    ).rejects.toMatchObject({ status: 404, code: 'SEASON_NOT_FOUND' });
  });

  it('says so when no season has started yet', async () => {
    const store = fakeStore({ findSeason: vi.fn(async () => undefined) });
    await expect(createDashboardService(store).summary({ period: 'season' })).rejects.toMatchObject({
      status: 404,
      message: 'No season has started yet',
    });
  });
});

describe('pages', () => {
  it('pages the machines over the period, idle only when asked', async () => {
    const store = fakeStore();
    const page = await createDashboardService(store).machines({
      period: 'week',
      idleOnly: true,
      page: 2,
      pageSize: 10,
    });
    expect(store.listMachines).toHaveBeenCalledWith(
      expect.objectContaining({ from: '2026-12-13', until: '2026-12-19' }),
      true,
      10,
      10,
    );
    expect(page).toMatchObject({ total: 25, page: 2, pages: 3 });
  });

  it('pages the villages that owe money', async () => {
    const store = fakeStore();
    const page = await createDashboardService(store).villageDues({ page: 1, pageSize: 20 });
    expect(store.listVillageDues).toHaveBeenCalledWith(20, 0);
    expect(page).toMatchObject({ total: 40, pages: 2 });
  });
});
