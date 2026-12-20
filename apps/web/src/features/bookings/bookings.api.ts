// Booking board queries and the live-update subscription. Server events carry ids only, so the
// screen refetches the schedule and queue instead of patching rows by hand.
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BookingUpdateInput,
  BreakdownInput,
  BreakdownResult,
  CancelInput,
  LeaveInput,
  OperatorItem,
  PageResult,
  QueueJumpInput,
  RescheduleInput,
  SlotOffer,
} from '@dharti/shared';
import { getJson, patchJson, postJson } from '../../lib/api-client';
import { openEventStream } from '../../lib/event-stream';
import { farmerKeys } from '../farmers/farmers.api';
import { requestKeys } from '../requests/requests.api';

export type Machine = { id: number; code: string; type: string; status: string };
export type MachineBlock = {
  id: number;
  machineId: number;
  kind: string;
  bookingId: number | null;
  farmerName: string | null;
  villageName: string | null;
  startsAt: string;
  endsAt: string;
  travelMinutes: number;
  note: string | null;
};
export type OperatorBlock = {
  id: number;
  operatorId: number;
  operatorName: string;
  kind: string;
  bookingId: number | null;
  startsAt: string;
  endsAt: string;
  note: string | null;
};
export type DaySchedule = {
  date: string;
  machines: Machine[];
  machineBlocks: MachineBlock[];
  operatorBlocks: OperatorBlock[];
};
export type QueueEntry = {
  bookingId: number;
  serviceId: number;
  serviceName: string;
  position: number;
  farmerId: number;
  farmerName: string;
  villageName: string;
  preferredDate: string;
  queuedAt: string;
  priority: number;
  overrideReason: string | null;
};
export type QueuePage = { items: QueueEntry[]; total: number; page: number; pageSize: number; pages: number };

export const bookingKeys = {
  all: ['bookings'] as const,
  schedule: (date: string) => [...bookingKeys.all, 'schedule', date] as const,
  queue: (page: number) => [...bookingKeys.all, 'queue', page] as const,
};

export function useSchedule(date: string) {
  return useQuery({
    queryKey: bookingKeys.schedule(date),
    queryFn: () => getJson<DaySchedule>(`/schedule?date=${encodeURIComponent(date)}`),
  });
}

/** Freed machine slots with the waiting farmers the office could offer each one to. */
export function useSlotOffers() {
  return useQuery({
    queryKey: [...bookingKeys.all, 'offers'] as const,
    queryFn: () => getJson<{ items: SlotOffer[] }>('/queue/offers'),
  });
}

export function useQueue(page: number) {
  return useQuery({
    queryKey: bookingKeys.queue(page),
    queryFn: () => getJson<QueuePage>(`/queue?page=${page}&pageSize=10`),
    placeholderData: (previous) => previous,
  });
}

/** Keeps the board live: any schedule or queue event refetches the open screen, and so does a reconnect. */
export function useLiveBoard(onStatusChange?: (connected: boolean) => void) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
    return openEventStream(
      { 'schedule.changed': refresh, 'queue.changed': refresh },
      {
        onConnected: (reconnected) => {
          // Changes made while the stream was down were never heard, so the board is read again.
          if (reconnected) refresh();
          onStatusChange?.(true);
        },
        onDisconnected: () => onStatusChange?.(false),
      },
    );
  }, [queryClient, onStatusChange]);
}

export type RentalService = {
  id: number;
  code: string;
  name: string;
  nameHi: string;
  billingUnit: string;
  needsOperator: boolean;
};

export function useServices() {
  return useQuery({
    queryKey: [...bookingKeys.all, 'services'] as const,
    queryFn: () => getJson<{ items: RentalService[] }>('/services'),
    staleTime: 10 * 60_000,
  });
}

/** Enough to show every operator in one choice list. */
const ALL_OPERATORS = 100;

export function useOperators() {
  return useQuery({
    queryKey: [...bookingKeys.all, 'operators'] as const,
    queryFn: () => getJson<PageResult<OperatorItem>>(`/operators?pageSize=${ALL_OPERATORS}`),
    staleTime: 10 * 60_000,
  });
}

/** One office action on the board. The grid and the waiting list refresh after it. */
function useBoardAction<Input, Result>(send: (input: Input) => Promise<Result>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    // A farmer's profile lists their bookings, so it is read again too.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: bookingKeys.all }),
        queryClient.invalidateQueries({ queryKey: farmerKeys.all }),
      ]),
  });
}

/** Moves a booking to another time, or gives a waiting one its first slot. */
export const useReschedule = (bookingId: number) =>
  useBoardAction((input: RescheduleInput) => postJson<void>(`/bookings/${bookingId}/reschedule`, input));

/** Corrects the day, crop or size the farmer asked for. */
export const useUpdateBooking = (bookingId: number) =>
  useBoardAction((input: BookingUpdateInput) =>
    patchJson<{ bookingId: number; status: string }>(`/bookings/${bookingId}`, input),
  );

export const useCancelBooking = (bookingId: number) =>
  useBoardAction((input: CancelInput) => postJson<void>(`/bookings/${bookingId}/cancel`, input));

export const useQueueJump = (bookingId: number) =>
  useBoardAction((input: QueueJumpInput) =>
    postJson<{ toPosition: number }>(`/bookings/${bookingId}/queue-jump`, input),
  );

export const useAddLeave = () =>
  useBoardAction(({ operatorId, ...input }: LeaveInput & { operatorId: number }) =>
    postJson<{ reassigned: { bookingId: number }[] }>(`/operators/${operatorId}/leave`, input),
  );

export const useReportBreakdown = () =>
  useBoardAction(({ machineId, ...input }: BreakdownInput & { machineId: number }) =>
    postJson<BreakdownResult>(`/machines/${machineId}/breakdown`, input),
  );

export type NewBooking = {
  farmerId: number;
  fieldId: number;
  serviceId: number;
  preferredDate: string;
  estimatedQuantity: number;
  slot?: { startsAt: string; hours: number };
  requestId?: number;
};
export type CreatedBooking = { id: number; status: 'scheduled' | 'queued'; queuePosition: number | null };

export function useCreateBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewBooking) => postJson<CreatedBooking>('/bookings', input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: bookingKeys.all }),
        // A booking made from a request closes that request.
        queryClient.invalidateQueries({ queryKey: requestKeys.all }),
      ]),
  });
}
