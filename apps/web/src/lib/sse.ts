// Live updates: listens to /api/events and refreshes the screens whose data an event changed. No screen polls.
import { useEffect } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { refreshSession } from './api-client';
import { billingKeys } from '../features/billing/billing.api';
import { dashboardKeys } from '../features/dashboard/dashboard.api';
import { farmerKeys } from '../features/farmers/farmers.api';
import { jobKeys } from '../features/jobs/jobs.api';
import { machineKeys } from '../features/machines/machines.api';
import { outboxKeys } from '../features/outbox/outbox.api';
import { partnerKeys } from '../features/partners/partners.api';
import { paymentClaimKeys } from '../features/payment-claims/payment-claims.api';
import { requestKeys } from '../features/requests/requests.api';
import { signupKeys } from '../features/signups/signups.api';
import { toolKeys } from '../features/tools/tools.api';
import { workshopKeys } from '../features/workshop/workshop.api';

/** Each live event and the query keys it makes stale. A module adds its own events here as it lands. */
const EVENT_KEYS: Record<string, QueryKey[]> = {
  'farmer.changed': [farmerKeys.all],
  // The operator's day, and the job card behind it, change when a job is started, finished or confirmed. Finishing
  // one also moves the engine's meter closer to its service.
  'job-card.changed': [jobKeys.all, dashboardKeys.all, workshopKeys.serviceDue(), machineKeys.all],
  'request.changed': [requestKeys.all],
  'outbox.changed': [outboxKeys.all],
  // A bill or a payment changes a farmer's khata, which an open profile and the owner's dues show.
  // A bill on a partner's machine also earns the partner their share.
  'invoice.created': [billingKeys.all, farmerKeys.all, dashboardKeys.all, partnerKeys.all],
  'payment.recorded': [billingKeys.all, farmerKeys.all, dashboardKeys.all],
  // A farmer reported a payment, or someone in the office accepted or rejected it.
  'payment-claim.changed': [paymentClaimKeys.all],
  // A booking, a diesel fill or a workshop change moves the owner's use and cost numbers. Booked hours also count
  // against the hours an engine has left before its service.
  'schedule.changed': [dashboardKeys.all, workshopKeys.serviceDue(), machineKeys.all],
  'fuel.changed': [dashboardKeys.all],
  'tools.changed': [toolKeys.all],
  'parts.changed': [workshopKeys.parts()],
  // A new machine, a changed interval or a recorded service moves the fleet list and the service due list.
  'machine.changed': [machineKeys.all, workshopKeys.serviceDue()],
  // A partner listed equipment, or the office reviewed it or paid a partner.
  'partner_equipment.changed': [partnerKeys.all],
  'partner_wallet.changed': [partnerKeys.all],
  // Someone asked for a staff or operator account, or the owner decided a request.
  'signup_request.changed': [signupKeys.all],
};

export function useLiveUpdates(enabled: boolean): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    let source: EventSource | null = null;
    let stopped = false;
    // Events sent while the connection was down are lost, so after a reconnect everything listed here is refetched.
    let opened = false;
    function connect() {
      // The browser reconnects an EventSource by itself after a dropped connection, but gives up for good on a 401.
      // That happens when the access token has ended, so ask for a new one and open the stream again.
      const next = new EventSource('/api/events', { withCredentials: true });
      source = next;
      next.onopen = () => {
        if (opened)
          Object.values(EVENT_KEYS)
            .flat()
            .forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }));
        opened = true;
      };
      next.onerror = () => {
        if (next.readyState !== EventSource.CLOSED || stopped) return;
        void refreshSession().then((ok) => {
          if (ok && !stopped) connect();
        });
      };
      Object.entries(EVENT_KEYS).forEach(([name, keys]) =>
        next.addEventListener(name, () =>
          keys.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey })),
        ),
      );
    }
    connect();
    return () => {
      stopped = true;
      source?.close();
    };
  }, [enabled, queryClient]);
}
