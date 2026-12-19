// Requests: query keys, queries and mutations. The inbox refreshes on mutations and on the live request.changed event.
import { indiaLocalToInstant } from '@dharti/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CallBackInput,
  ContactLogInput,
  LoggedRequest,
  PageResult,
  RequestChannel,
  RequestItem,
  RequestStatus,
} from '@dharti/shared';
import { getJson, postJson } from '../../lib/api-client';
import { toQueryString } from '../../lib/query-string';

export type RequestFilters = { status: RequestStatus; channel?: RequestChannel; page: number };

export const REQUESTS_PAGE_SIZE = 20;

export const requestKeys = {
  all: ['requests'] as const,
  lists: () => [...requestKeys.all, 'list'] as const,
  list: (filters: RequestFilters) => [...requestKeys.lists(), filters] as const,
};

/** Opens the booking form for a caller. Booking there answers this request. */
export const bookRequestPath = (farmerId: number, requestId: number) =>
  `/bookings${toQueryString({ farmer: farmerId, request: requestId })}`;

/** One page of requests, oldest first (the person who called first is served first). */
export function useRequests(filters: RequestFilters) {
  return useQuery({
    queryKey: requestKeys.list(filters),
    queryFn: () =>
      getJson<PageResult<RequestItem>>(
        `/requests${toQueryString({ ...filters, pageSize: REQUESTS_PAGE_SIZE })}`,
      ),
    placeholderData: keepPreviousData,
  });
}

export function useLogContact() {
  const queryClient = useQueryClient();
  return useMutation({
    /** A missed call has its own route; the other channels share one. */
    mutationFn: ({ channel, callerPhone, note, calledAt }: ContactLogInput) =>
      channel === 'missed_call'
        ? postJson<LoggedRequest>('/requests/missed-call', {
            phone: callerPhone,
            // The time is kept as the person typed it, so a late entry is queued at the real call time.
            ...(calledAt ? { calledAt: indiaLocalToInstant(calledAt) } : {}),
          })
        : postJson<LoggedRequest>('/requests', { channel, callerPhone, ...(note ? { note } : {}) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: requestKeys.all }),
  });
}

export function useCallBack(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CallBackInput) => postJson<RequestItem>(`/requests/${id}/call-back`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: requestKeys.all }),
  });
}
