// Live updates: listens to /api/events and refreshes the screens whose data an event changed. No screen polls.
import { useEffect } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { dashboardKeys } from '../features/dashboard/dashboard.api';
import { portalKeys } from '../features/farmer-portal/portal.api';
import { farmerKeys } from '../features/farmers/farmers.api';
import { jobKeys } from '../features/jobs/jobs.api';
import { machineKeys } from '../features/machines/machines.api';
import { outboxKeys } from '../features/outbox/outbox.api';
import { paymentClaimKeys } from '../features/payment-claims/payment-claims.api';
import { requestKeys } from '../features/requests/requests.api';
import { workshopKeys } from '../features/workshop/workshop.api';

/** Each live event and the query keys it makes stale. A module adds its own events here as it lands. */
const EVENT_KEYS: Record<string, QueryKey[]> = {
  'farmer.changed': [farmerKeys.all],
  // The operator's day, and the job card behind it, change when a job is started, finished or confirmed. Finishing
  // one also moves the engine's meter closer to its service.
  'job-card.changed': [jobKeys.all, dashboardKeys.all, workshopKeys.serviceDue(), machineKeys.all],
  'request.changed': [requestKeys.all],
  'outbox.changed': [outboxKeys.all],
  // A bill or a payment changes a farmer's khata, which an open profile and the owner's dues show. A billed job
  // also shows its bill, and both change what the farmer has left to pay.
  'invoice.created': [farmerKeys.all, dashboardKeys.all, jobKeys.all, paymentClaimKeys.all],
  'payment.recorded': [farmerKeys.all, dashboardKeys.all, paymentClaimKeys.all],
  'payment-claim.changed': [paymentClaimKeys.all],
  // A booking, a diesel fill or a workshop change moves the owner's use and cost numbers. Booked hours also count
  // against the hours an engine has left before its service.
  'schedule.changed': [dashboardKeys.all, workshopKeys.serviceDue(), machineKeys.all, portalKeys.all],
  // A farmer sees their place in the queue move.
  'queue.changed': [portalKeys.all],
  'fuel.changed': [dashboardKeys.all],
  'parts.changed': [workshopKeys.parts()],
  // A new machine, a changed interval or a recorded service moves the fleet list and the service due list.
  'machine.changed': [machineKeys.all, workshopKeys.serviceDue()],
};

export function useLiveUpdates(enabled: boolean): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    // The browser reconnects an EventSource by itself after a dropped connection.
    const source = new EventSource('/api/events', { withCredentials: true });
    // Events sent while the connection was down are lost, so after a reconnect everything listed here is refetched.
    let opened = false;
    source.onopen = () => {
      if (opened)
        Object.values(EVENT_KEYS)
          .flat()
          .forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
      opened = true;
    };
    const handlers = Object.entries(EVENT_KEYS).map(([name, keys]) => {
      const handler = () => keys.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
      source.addEventListener(name, handler);
      return [name, handler] as const;
    });
    return () => {
      handlers.forEach(([name, handler]) => source.removeEventListener(name, handler));
      source.close();
    };
  }, [enabled, queryClient]);
}
