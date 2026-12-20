// Workshop: engines due for service (PS-19) and spare parts (PS-20). Both refresh on live events (lib/sse.ts).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PageResult, ServiceDueItem, SparePartItem, SparePartPurchaseInput } from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

export type ServiceDueFilters = { dueOnly: boolean; page: number };
export type SparePartFilters = { q?: string; reorderOnly: boolean; page: number };

export const workshopKeys = {
  all: ['workshop'] as const,
  serviceDue: () => [...workshopKeys.all, 'service-due'] as const,
  serviceDueList: (filters: ServiceDueFilters) => [...workshopKeys.serviceDue(), filters] as const,
  parts: () => [...workshopKeys.all, 'parts'] as const,
  partList: (filters: SparePartFilters) => [...workshopKeys.parts(), filters] as const,
};

/** One page of engines, the fewest hours left before the service first. */
export function useServiceDue({ dueOnly, page }: ServiceDueFilters) {
  return useQuery({
    queryKey: workshopKeys.serviceDueList({ dueOnly, page }),
    queryFn: () =>
      getJson<PageResult<ServiceDueItem>>(
        `/machines/service-due${toQueryString({ page, dueOnly: dueOnly ? 'true' : undefined })}`,
      ),
    placeholderData: keepPreviousData,
  });
}

/** One page of spare parts, the ones to reorder first. */
export function useSpareParts(filters: SparePartFilters) {
  return useQuery({
    queryKey: workshopKeys.partList(filters),
    queryFn: () =>
      getJson<PageResult<SparePartItem>>(
        `/spare-parts${toQueryString({ ...filters, reorderOnly: filters.reorderOnly ? 'true' : undefined })}`,
      ),
    placeholderData: keepPreviousData,
  });
}

/** Records parts that arrived; the answer is the part with its new stock. */
export function useRecordPurchase(partId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SparePartPurchaseInput) =>
      postJson<SparePartItem>(`/spare-parts/${partId}/purchases`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workshopKeys.parts() }),
  });
}
