// Farmers: query keys, queries and mutations. Lists refresh on mutations and on the live farmer.changed event.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FarmerAccess,
  FarmerAccessInput,
  FarmerCreateInput,
  FarmerUpdateInput,
  FarmerListItem,
  FarmerProfile,
  FieldCreateInput,
  FieldItem,
  PageResult,
  PlaceLookupResult,
  VillageCreateInput,
  VillageItem,
} from '@dharti/shared';
import { getJson, patchJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

export type FarmerFilters = {
  q?: string;
  villageId?: number;
  login?: 'waiting';
  sort: 'name' | 'newest';
  page: number;
};

export const FARMERS_PAGE_SIZE = 20;
/** Enough to show every field of one farmer in a choice list. */
export const WHOLE_LIST = 100;
const VILLAGE_CHOICES = 8;
const THIRTY_MINUTES = 30 * 60 * 1000;

/** Whose records: a farmer the office opened, or the signed-in farmer's own. */
export type FarmerScope = number | 'me';
const farmerPath = (scope: FarmerScope) => (scope === 'me' ? '/my' : `/farmers/${scope}`);

export const farmerKeys = {
  all: ['farmers'] as const,
  lists: () => [...farmerKeys.all, 'list'] as const,
  list: (filters: FarmerFilters) => [...farmerKeys.lists(), filters] as const,
  detail: (id: FarmerScope) => [...farmerKeys.all, 'detail', id] as const,
  fields: (id: FarmerScope, page: number, pageSize: number) =>
    [...farmerKeys.detail(id), 'fields', page, pageSize] as const,
  access: (id: number) => [...farmerKeys.detail(id), 'access'] as const,
};

export const villageKeys = {
  all: ['villages'] as const,
  search: (q: string) => [...villageKeys.all, q] as const,
  lookup: (q: string) => [...villageKeys.all, 'lookup', q] as const,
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
export function useFarmer(id: FarmerScope) {
  return useQuery({
    queryKey: farmerKeys.detail(id),
    queryFn: () => getJson<FarmerProfile>(farmerPath(id)),
    enabled: id === 'me' || id > 0,
    staleTime: 0,
  });
}

export function useFarmerFields(id: FarmerScope, page: number, pageSize = 10) {
  return useQuery({
    queryKey: farmerKeys.fields(id, page, pageSize),
    queryFn: () =>
      getJson<PageResult<FieldItem>>(`${farmerPath(id)}/fields${toQueryString({ page, pageSize })}`),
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

/**
 * Villages found on OpenStreetMap through our API. The API already falls back when the map fails, so a
 * failed request is not retried, and an answer is kept for 30 minutes like other reference data.
 */
export function usePlaceLookup(q: string) {
  return useQuery({
    queryKey: villageKeys.lookup(q),
    queryFn: () => getJson<PlaceLookupResult>(`/villages/lookup${toQueryString({ q })}`),
    enabled: q.length > 0,
    staleTime: THIRTY_MINUTES,
    retry: false,
  });
}

/** Saves a village picked from the map (or gets the one already saved), then refreshes the village lists. */
export function useAddVillage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: VillageCreateInput) => postJson<VillageItem>('/villages', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: villageKeys.all }),
  });
}

export function useCreateFarmer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FarmerCreateInput) => postJson<FarmerProfile>('/farmers', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: farmerKeys.lists() }),
  });
}

/** The office corrects a farmer's name, phone, village or language. */
export function useUpdateFarmer(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FarmerUpdateInput) => patchJson<FarmerProfile>(`/farmers/${id}`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: farmerKeys.all }),
  });
}

export function useAddField(farmerId: FarmerScope) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FieldCreateInput) => postJson<FieldItem>(`${farmerPath(farmerId)}/fields`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: farmerKeys.detail(farmerId) }),
  });
}

/** Whether a farmer can sign in to their own portal. */
export function useFarmerAccess(farmerId: number) {
  return useQuery({
    queryKey: farmerKeys.access(farmerId),
    queryFn: () => getJson<FarmerAccess>(`/farmers/${farmerId}/access`),
  });
}

export function useGiveFarmerAccess(farmerId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: FarmerAccessInput) => postJson<FarmerAccess>(`/farmers/${farmerId}/access`, input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: farmerKeys.access(farmerId) }),
        // The farmer leaves the list of sign-ups to call.
        queryClient.invalidateQueries({ queryKey: farmerKeys.lists() }),
      ]),
  });
}
