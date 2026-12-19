// Owner dashboard: the period's totals, profit and use per machine, and dues by village. Money, so it refreshes on
// bills, payments and finished jobs (lib/sse.ts) instead of waiting for the usual 30 seconds.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  DashboardMachine,
  DashboardPeriod,
  DashboardSummary,
  PageResult,
  VillageDues,
} from '@dharti/shared';
import { getJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

/** The days on screen: a period, and for a season, which one (none means the season running today). */
export type DashboardPeriodFilter = { period: DashboardPeriod; seasonId?: number };

export const dashboardKeys = {
  all: ['dashboard'] as const,
  summary: (filter: DashboardPeriodFilter) => [...dashboardKeys.all, 'summary', filter] as const,
  machines: (filter: DashboardPeriodFilter & { idleOnly: boolean; page: number }) =>
    [...dashboardKeys.all, 'machines', filter] as const,
  dues: (page: number) => [...dashboardKeys.all, 'dues', page] as const,
};

export function useDashboardSummary(filter: DashboardPeriodFilter) {
  return useQuery({
    queryKey: dashboardKeys.summary(filter),
    queryFn: () => getJson<DashboardSummary>(`/dashboard${toQueryString(filter)}`),
    placeholderData: keepPreviousData,
  });
}

export function useDashboardMachines(filter: DashboardPeriodFilter & { idleOnly: boolean; page: number }) {
  return useQuery({
    queryKey: dashboardKeys.machines(filter),
    queryFn: () =>
      getJson<PageResult<DashboardMachine>>(
        `/dashboard/machines${toQueryString({ ...filter, idleOnly: filter.idleOnly ? 'true' : undefined })}`,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useVillageDues(page: number) {
  return useQuery({
    queryKey: dashboardKeys.dues(page),
    queryFn: () => getJson<PageResult<VillageDues>>(`/dashboard/dues${toQueryString({ page })}`),
    placeholderData: keepPreviousData,
  });
}
