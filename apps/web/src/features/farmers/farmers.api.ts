// Farmers: query keys, queries and mutations. Lists refresh on mutations and on the live farmer.changed event.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FarmerCreateInput,
  FarmerListItem,
  FarmerProfile,
  FieldCreateInput,
  FieldItem,
  PageResult,
  VillageItem,
} from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

export type FarmerFilters = { q?: string; villageId?: number; sort: 'name' | 'newest'; page: number };

export const FARMERS_PAGE_SIZE = 20;
const VILLAGE_CHOICES = 8;
const THIRTY_MINUTES = 30 * 60 * 1000;

export const farmerKeys = {
  all: ['farmers'] as const,
  lists: () => [...farmerKeys.all, 'list'] as const,
  list: (filters: FarmerFilters) => [...farmerKeys.lists(), filters] as const,
  detail: (id: number) => [...farmerKeys.all, 'detail', id] as const,
  fields: (id: number, page: number) => [...farmerKeys.detail(id), 'fields', page] as const,
};

export const villageKeys = {
  all: ['villages'] as const,
  search: (q: string) => [...villageKeys.all, q] as const,
};

/** One page of farmers; the previous page stays on screen while the next one loads. */
export function useFarmers(filters: FarmerFilters) {
  return useQuery({
    queryKey: farmerKeys.list(filters),
    queryFn: () =>
      getJson<PageResult<FarmerListItem>>(
        `/farmers${toQueryString({ ...filters, pageSize: FARMERS_PAGE_SIZE })}`,
      ),
    placeholderData: keepPreviousData,
  });
}

/** A farmer's profile holds their khata, so it is always checked again (standards section 8). */
export function useFarmer(id: number) {
  return useQuery({
    queryKey: farmerKeys.detail(id),
    queryFn: () => getJson<FarmerProfile>(`/farmers/${id}`),
    staleTime: 0,
  });
}

export function useFarmerFields(id: number, page: number) {
  return useQuery({
    queryKey: farmerKeys.fields(id, page),
    queryFn: () =>
      getJson<PageResult<FieldItem>>(`/farmers/${id}/fields${toQueryString({ page, pageSize: 10 })}`),
    placeholderData: keepPreviousData,
  });
}

/** Villages are reference data, so a search result is kept for 30 minutes. */
export function useVillages(q: string) {
  return useQuery({
    queryKey: villageKeys.search(q),
    queryFn: () =>
      getJson<PageResult<VillageItem>>(`/villages${toQueryString({ q, pageSize: VILLAGE_CHOICES })}`),
    staleTime: THIRTY_MINUTES,
    placeholderData: keepPreviousData,
  });
}

export function useCreateFarmer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FarmerCreateInput) => postJson<FarmerProfile>('/farmers', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: farmerKeys.lists() }),
  });
}

export function useAddField(farmerId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FieldCreateInput) => postJson<FieldItem>(`/farmers/${farmerId}/fields`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: farmerKeys.detail(farmerId) }),
  });
}
