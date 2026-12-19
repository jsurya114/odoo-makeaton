// Connects PostgreSQL LISTEN/NOTIFY to the SSE hub. A service calls publish() after a write;
// every process listening on the channel then sends the event to its open screens.

import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import pg from 'pg';
import type { Database } from './db.ts';
import { logger } from './logger.ts';
import type { EventHub, LiveEvent } from './sse.ts';

export const EVENT_CHANNEL = 'dharti_events';

/** What a service calls after it writes, so it never imports the database or the stream itself. */
export type Notifier = (event: LiveEvent) => Promise<void>;
// PostgreSQL limits a notification to 8000 bytes; keep payloads small and ids only.
const MAX_PAYLOAD_BYTES = 7000;

export async function publish(db: Kysely<Database>, event: LiveEvent): Promise<void> {
  const payload = JSON.stringify(event);
  if (Buffer.byteLength(payload) > MAX_PAYLOAD_BYTES)
    throw new Error('Event payload is too large; send ids only');
  await sql`SELECT pg_notify(${EVENT_CHANNEL}, ${payload})`.execute(db);
}

export function parseEvent(payload: string | undefined): LiveEvent | null {
  try {
    const value = JSON.parse(payload ?? '') as LiveEvent;
    return typeof value?.name === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** Starts a dedicated connection that listens for events and reconnects if it drops. Returns a stop function. */
export function startEventListener(connectionString: string, hub: EventHub): () => void {
  let stopped = false;
  let client: pg.Client | undefined;

  async function connect(): Promise<void> {
    if (stopped) return;
    client = new pg.Client({ connectionString });
    client.on('notification', (message) => {
      const event = parseEvent(message.payload);
      if (event) hub.broadcast(event);
    });
    client.on('error', (error) => {
      logger.error('Event listener lost its connection', { error: String(error) });
      void client?.end().catch(() => undefined);
      if (!stopped) setTimeout(() => void connect(), 2000).unref();
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${EVENT_CHANNEL}`);
    } catch (error) {
      logger.error('Event listener could not connect', { error: String(error) });
      if (!stopped) setTimeout(() => void connect(), 2000).unref();
    }
  }

  void connect();
  return () => {
    stopped = true;
    void client?.end().catch(() => undefined);
  };
}
