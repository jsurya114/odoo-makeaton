// The farmer's own bookings. The keys sit under the job keys, so starting, finishing or confirming a job refreshes
// this screen too, without the job screens knowing about the portal.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PageResult, PortalBooking, PortalBookingInput } from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';
import { jobKeys } from '../jobs/jobs.api';

const PAGE_SIZE = 10;

export const portalKeys = {
  all: [...jobKeys.all, 'mine'] as const,
  list: (page: number) => [...portalKeys.all, 'list', page] as const,
  booking: (id: number) => [...portalKeys.all, 'booking', id] as const,
};

export function useMyBookings(page: number) {
  return useQuery({
    queryKey: portalKeys.list(page),
    queryFn: () =>
      getJson<PageResult<PortalBooking>>(`/my/bookings${toQueryString({ page, pageSize: PAGE_SIZE })}`),
    placeholderData: keepPreviousData,
  });
}

export function useMyBooking(id: number) {
  return useQuery({
    queryKey: portalKeys.booking(id),
    queryFn: () => getJson<PortalBooking>(`/my/bookings/${id}`),
  });
}

export function useBookMachine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PortalBookingInput) => postJson<PortalBooking>('/my/bookings', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
}
