// The tools desk: tools free to lend, tools out with farmers, and taking one back (PS-16, PS-17).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AvailableTool,
  PageResult,
  ToolCheckoutCreateInput,
  ToolCheckoutItem,
  ToolCheckoutListQuery,
  ToolCheckoutReturnInput,
} from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';
import { billingKeys } from '../billing/billing.api';

export type ToolFilters = { q?: string; status: ToolCheckoutListQuery['status']; page: number };

export const toolKeys = {
  all: ['tools'] as const,
  available: (q: string) => [...toolKeys.all, 'available', q] as const,
  checkouts: (filters: ToolFilters) => [...toolKeys.all, 'checkouts', filters] as const,
};

/** Tools that can go out now, by code. The search narrows them, so one page is enough to choose from. */
export function useAvailableTools(q: string) {
  return useQuery({
    queryKey: toolKeys.available(q),
    queryFn: () =>
      getJson<PageResult<AvailableTool>>(`/tools/available${toQueryString({ q: q || undefined })}`),
    placeholderData: keepPreviousData,
  });
}

export function useToolCheckouts(filters: ToolFilters) {
  return useQuery({
    queryKey: toolKeys.checkouts(filters),
    queryFn: () => getJson<PageResult<ToolCheckoutItem>>(`/tool-checkouts${toQueryString(filters)}`),
    placeholderData: keepPreviousData,
  });
}

export function useLendTool() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ToolCheckoutCreateInput) => postJson<ToolCheckoutItem>('/tool-checkouts', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: toolKeys.all }),
  });
}

/** Taking a tool back also bills it, so the khata is read again. */
export function useReturnTool(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ToolCheckoutReturnInput) =>
      postJson<ToolCheckoutItem>(`/tool-checkouts/${id}/return`, input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: toolKeys.all }),
        queryClient.invalidateQueries({ queryKey: billingKeys.all }),
      ]),
  });
}
