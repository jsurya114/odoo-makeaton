// Proves the dashboard filters accept only the periods and flags the screen sends.

import { describe, expect, it } from 'vitest';
import {
  dashboardMachinesQuerySchema,
  dashboardPeriodSchema,
  shareCreateSchema,
  shareTokenParamSchema,
  sharedReportShows,
} from './dashboard.ts';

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

describe('shareCreateSchema', () => {
  it('defaults to the owner summary and reads days from a form', () => {
    expect(shareCreateSchema.parse({ days: '7' })).toEqual({ report: 'owner_summary', days: 7 });
  });

  it('refuses a report the table does not allow and days outside 1 to 30', () => {
    expect(shareCreateSchema.safeParse({ report: 'farmers', days: 7 }).success).toBe(false);
    expect(shareCreateSchema.safeParse({ days: 0 }).success).toBe(false);
    expect(shareCreateSchema.safeParse({ days: 31 }).success).toBe(false);
    expect(shareCreateSchema.safeParse({ days: true }).success).toBe(false);
  });
});

describe('shareTokenParamSchema', () => {
  it('accepts only a uuid', () => {
    expect(shareTokenParamSchema.safeParse({ token: '6f1c2d3e-0000-4000-8000-000000000001' }).success).toBe(
      true,
    );
    expect(shareTokenParamSchema.safeParse({ token: '1' }).success).toBe(false);
  });
});

describe('sharedReportShows', () => {
  it('shows the whole dashboard for the owner summary and one table for the others', () => {
    expect(sharedReportShows('owner_summary', 'dues')).toBe(true);
    expect(sharedReportShows('machine_profit', 'machines')).toBe(true);
    expect(sharedReportShows('machine_profit', 'summary')).toBe(false);
    expect(sharedReportShows('dues_by_village', 'machines')).toBe(false);
  });
});
