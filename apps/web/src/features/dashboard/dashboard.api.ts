// Owner dashboard: the period's totals, profit and use per machine, and dues by village. Money, so it refreshes on
// bills, payments and finished jobs (lib/sse.ts) instead of waiting for the usual 30 seconds.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DashboardMachine,
  DashboardPeriod,
  DashboardSummary,
  PageResult,
  ReportShare,
  ShareCreateInput,
  SharedReportView,
  VillageDues,
} from '@dharti/shared';
import { deleteRequest, getJson, postJson } from '../../lib/api-client';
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

// ---------- Read-only share links (PS-30) ----------

export const shareKeys = {
  all: ['shares'] as const,
  list: (page: number) => [...shareKeys.all, 'list', page] as const,
  view: (token: string) => [...shareKeys.all, 'view', token] as const,
  machines: (token: string, page: number) => [...shareKeys.all, 'machines', token, page] as const,
  dues: (token: string, page: number) => [...shareKeys.all, 'dues', token, page] as const,
};

/** The owner's links that still work. */
export function useShares(page: number) {
  return useQuery({
    queryKey: shareKeys.list(page),
    queryFn: () => getJson<PageResult<ReportShare>>(`/dashboard/shares${toQueryString({ page })}`),
    placeholderData: keepPreviousData,
  });
}

export function useCreateShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ShareCreateInput) => postJson<ReportShare>('/dashboard/shares', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shareKeys.all }),
  });
}

export function useRevokeShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => deleteRequest(`/dashboard/shares/${token}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shareKeys.all }),
  });
}

/** What a link shows, read by anyone holding it, signed in or not. A dead link is not retried. */
export function useSharedReport(token: string) {
  return useQuery({
    queryKey: shareKeys.view(token),
    queryFn: () => getJson<SharedReportView>(`/shared/${token}`),
    retry: false,
  });
}

export function useSharedMachines(token: string, page: number, enabled: boolean) {
  return useQuery({
    queryKey: shareKeys.machines(token, page),
    queryFn: () =>
      getJson<PageResult<DashboardMachine>>(`/shared/${token}/machines${toQueryString({ page })}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useSharedDues(token: string, page: number, enabled: boolean) {
  return useQuery({
    queryKey: shareKeys.dues(token, page),
    queryFn: () => getJson<PageResult<VillageDues>>(`/shared/${token}/dues${toQueryString({ page })}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}
