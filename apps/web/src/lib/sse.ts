// Live updates: listens to /api/events and refreshes the screens whose data an event changed. No screen polls.
import { useEffect } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { farmerKeys } from '../features/farmers/farmers.api';

/** Each live event and the query keys it makes stale. A module adds its own events here as it lands. */
const EVENT_KEYS: Record<string, QueryKey[]> = {
  'farmer.changed': [farmerKeys.all],
};

export function useLiveUpdates(enabled: boolean): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    // The browser reconnects an EventSource by itself after a dropped connection.
    const source = new EventSource('/api/events', { withCredentials: true });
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
