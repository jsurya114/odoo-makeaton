// Server-Sent Events: one hub holds the open connections and sends each event to all of them.
// Screens use the event name to refresh what they show (engineering standards section 8); no screen polls.

import type { Response } from 'express';

export interface LiveEvent {
  name: string;
  data?: unknown;
}

export interface EventHub {
  subscribe(res: Response): () => void;
  broadcast(event: LiveEvent): void;
  clients(): number;
}

const HEARTBEAT_MS = 25_000;

export function createEventHub(heartbeatMs: number = HEARTBEAT_MS): EventHub {
  const clients = new Set<Response>();
  let timer: NodeJS.Timeout | undefined;

  function ensureTimer() {
    if (timer || clients.size === 0) return;
    // A comment line keeps proxies and phones from closing an idle connection.
    timer = setInterval(() => clients.forEach((res) => res.write(': ping\n\n')), heartbeatMs);
    timer.unref();
  }

  return {
    subscribe(res) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(': connected\n\n');
      clients.add(res);
      ensureTimer();
      return () => {
        clients.delete(res);
        if (clients.size === 0 && timer) {
          clearInterval(timer);
          timer = undefined;
        }
      };
    },
    broadcast(event) {
      const frame = `event: ${event.name}\ndata: ${JSON.stringify(event.data ?? {})}\n\n`;
      clients.forEach((res) => res.write(frame));
    },
    clients: () => clients.size,
  };
}
