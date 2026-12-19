// Proves the dashboard filters accept only the periods and flags the screen sends.

import { describe, expect, it } from 'vitest';
import { dashboardMachinesQuerySchema, dashboardPeriodSchema } from './dashboard.ts';

describe('dashboardPeriodSchema', () => {
  it('defaults to today and reads a season id from the query string', () => {
    expect(dashboardPeriodSchema.parse({})).toEqual({ period: 'today' });
    expect(dashboardPeriodSchema.parse({ period: 'season', seasonId: '2' })).toEqual({
      period: 'season',
      seasonId: 2,
    });
  });

  it('refuses an unknown period or a season id that is not a whole number', () => {
    expect(dashboardPeriodSchema.safeParse({ period: 'year' }).success).toBe(false);
    expect(dashboardPeriodSchema.safeParse({ period: 'season', seasonId: '1e2' }).success).toBe(false);
  });
});

describe('dashboardMachinesQuerySchema', () => {
  it('pages the list and reads idleOnly as true or false only', () => {
    expect(dashboardMachinesQuerySchema.parse({ idleOnly: 'true' })).toEqual({
      period: 'today',
      idleOnly: true,
      page: 1,
      pageSize: 20,
    });
    expect(dashboardMachinesQuerySchema.safeParse({ idleOnly: 'yes' }).success).toBe(false);
  });
});
