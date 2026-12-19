// Machinery: the fleet, adding a machine, its service interval and recording a service. Refreshes on live events.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  MachineCreateInput,
  MachineItem,
  MachineServiceInput,
  MachineTypeItem,
  MachineUpdateInput,
  PageResult,
} from '@dharti/shared';
import { getJson, patchJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';
import { workshopKeys } from '../workshop/workshop.api';

export type MachineFilters = { q?: string; machineTypeId?: string; status?: string; page: number };

export const machineKeys = {
  all: ['machines'] as const,
  types: () => [...machineKeys.all, 'types'] as const,
  list: (filters: MachineFilters) => [...machineKeys.all, 'list', filters] as const,
};

/** The kinds of machine, for the picker and the filter. They only change with a migration. */
export function useMachineTypes() {
  return useQuery({
    queryKey: machineKeys.types(),
    queryFn: () => getJson<MachineTypeItem[]>('/machine-types'),
    staleTime: Infinity,
  });
}

/** One page of the fleet, the machines needing a service first. */
export function useMachines(filters: MachineFilters) {
  return useQuery({
    queryKey: machineKeys.list(filters),
    queryFn: () => getJson<PageResult<MachineItem>>(`/machines${toQueryString(filters)}`),
    placeholderData: keepPreviousData,
  });
}

/** A change to a machine moves the fleet list and the service due list. */
function useRefreshMachines() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: machineKeys.all }),
      queryClient.invalidateQueries({ queryKey: workshopKeys.serviceDue() }),
    ]);
}

export function useCreateMachine() {
  const refresh = useRefreshMachines();
  return useMutation({
    mutationFn: (input: MachineCreateInput) => postJson<MachineItem>('/machines', input),
    onSuccess: refresh,
  });
}

export function useUpdateMachine(id: number) {
  const refresh = useRefreshMachines();
  return useMutation({
    mutationFn: (input: MachineUpdateInput) => patchJson<MachineItem>(`/machines/${id}`, input),
    onSuccess: refresh,
  });
}

/** Records a service that was just done; the answer is the machine with its hours since service back at 0. */
export function useRecordService(id: number) {
  const refresh = useRefreshMachines();
  return useMutation({
    mutationFn: (input: MachineServiceInput) => postJson<MachineItem>(`/machines/${id}/service`, input),
    onSuccess: refresh,
  });
}
