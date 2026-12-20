// The tools desk: tools free to lend, tools out with farmers, and taking one back (PS-16, PS-17).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AvailableTool,
  PageResult,
  ToolCheckoutCreateInput,
  ToolCheckoutItem,
  ToolCheckoutListQuery,
  ToolCheckoutReturnInput,
  ToolQuote,
} from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';
import { billingKeys } from '../billing/billing.api';

export type ToolFilters = { q?: string; status: ToolCheckoutListQuery['status']; page: number };

export const toolKeys = {
  all: ['tools'] as const,
  available: (q: string) => [...toolKeys.all, 'available', q] as const,
  checkouts: (filters: ToolFilters) => [...toolKeys.all, 'checkouts', filters] as const,
  quote: (toolId: number, farmerId: number, dueBackAt: string) =>
    [...toolKeys.all, 'quote', toolId, farmerId, dueBackAt] as const,
};

/** What lending this tool to this farmer until then costs: worked out by the API, asked once all three are chosen. */
export function useToolQuote(toolId: number, farmerId: number, dueBackAt: string) {
  return useQuery({
    queryKey: toolKeys.quote(toolId, farmerId, dueBackAt),
    queryFn: () => getJson<ToolQuote>(`/tools/${toolId}/quote${toQueryString({ farmerId, dueBackAt })}`),
    enabled: toolId > 0 && farmerId > 0 && Boolean(dueBackAt),
    retry: false,
  });
}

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
