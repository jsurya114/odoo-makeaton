// Booking board queries and the live-update subscription. Server events carry ids only, so the
// screen refetches the schedule and queue instead of patching rows by hand.
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getJson, postJson } from '../../lib/api-client';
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

export function useQueue(page: number) {
  return useQuery({
    queryKey: bookingKeys.queue(page),
    queryFn: () => getJson<QueuePage>(`/queue?page=${page}&pageSize=10`),
    placeholderData: (previous) => previous,
  });
}

/** Keeps the board live: any schedule or queue event refetches the open screen. */
export function useLiveBoard(onStatusChange?: (connected: boolean) => void) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const source = new EventSource('/api/events', { withCredentials: true });
    const refresh = () => void queryClient.invalidateQueries({ queryKey: bookingKeys.all });
    source.addEventListener('schedule.changed', refresh);
    source.addEventListener('queue.changed', refresh);
    source.onopen = () => onStatusChange?.(true);
    source.onerror = () => onStatusChange?.(false);
    return () => source.close();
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
