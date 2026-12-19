// Owner dashboard rules (issue #6): which days "today", "week" and "season" mean, and the pages of machines and
// village dues. The numbers themselves are calculated in SQL (dashboard.queries.ts).

import type {
  DashboardMachine,
  DashboardMachinesQuery,
  DashboardPeriodQuery,
  DashboardRange,
  DashboardSummary,
  PageResult,
  VillageDues,
  VillageDuesQuery,
} from '@dharti/shared';
import { createPageResult, getOffset } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { DashboardStore } from './dashboard.queries.ts';

/** Enough seasons for the picker: this one and the few before it. */
export const SEASON_CHOICES = 6;

export interface DashboardService {
  summary(query: DashboardPeriodQuery): Promise<DashboardSummary>;
  machines(query: DashboardMachinesQuery): Promise<PageResult<DashboardMachine>>;
  villageDues(query: VillageDuesQuery): Promise<PageResult<VillageDues>>;
}

export function createDashboardService(store: DashboardStore): DashboardService {
  async function rangeOf({ period, seasonId }: DashboardPeriodQuery): Promise<DashboardRange> {
    if (period === 'season') {
      const season = await store.findSeason(seasonId);
      if (!season) {
        const message = seasonId === undefined ? 'No season has started yet' : 'Season not found';
        throw new HttpError(404, message, undefined, 'SEASON_NOT_FOUND');
      }
      return { period, from: season.startsOn, until: season.endsOn, season };
    }
    const { today, weekStart } = await store.today();
    return { period, from: period === 'week' ? weekStart : today, until: today, season: null };
  }

  return {
    async summary(query) {
      const range = await rangeOf(query);
      const [seasons, totals, dues] = await Promise.all([
        store.listSeasons(SEASON_CHOICES),
        store.totals(range),
        store.dues(),
      ]);
      return { range, seasons, ...totals, ...dues };
    },

    async machines(query) {
      const range = await rangeOf(query);
      const [items, total] = await Promise.all([
        store.listMachines(range, query.idleOnly, query.pageSize, getOffset(query)),
        store.countMachines(range, query.idleOnly),
      ]);
      return createPageResult(items, total, query);
    },

    async villageDues(query) {
      const [items, total] = await Promise.all([
        store.listVillageDues(query.pageSize, getOffset(query)),
        store.countVillageDues(),
      ]);
      return createPageResult(items, total, query);
    },
  };
}
