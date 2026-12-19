// Proves the event hub frames events correctly, reaches every open screen, and forgets closed ones.

import type { Response } from 'express';
import { describe, expect, it } from 'vitest';
import { parseEvent } from './events.ts';
import { createEventHub } from './sse.ts';

function fakeResponse() {
  const written: string[] = [];
  const res = { writeHead: () => res, write: (chunk: string) => written.push(chunk) } as unknown as Response;
  return { res, written };
}

describe('event hub', () => {
  it('sends a named event to every open screen and stops after unsubscribe', () => {
    const hub = createEventHub(60_000);
    const a = fakeResponse();
    const b = fakeResponse();
    const stopA = hub.subscribe(a.res);
    hub.subscribe(b.res);
    hub.broadcast({ name: 'schedule.changed', data: { machineId: 3 } });
    expect(a.written.at(-1)).toBe('event: schedule.changed\ndata: {"machineId":3}\n\n');
    expect(b.written.at(-1)).toBe(a.written.at(-1));
    stopA();
    hub.broadcast({ name: 'queue.changed' });
    expect(a.written.at(-1)).toBe('event: schedule.changed\ndata: {"machineId":3}\n\n');
    expect(b.written.at(-1)).toBe('event: queue.changed\ndata: {}\n\n');
    expect(hub.clients()).toBe(1);
  });
});

describe('parseEvent', () => {
  it('reads a valid payload and ignores junk', () => {
    expect(parseEvent('{"name":"payment.recorded","data":{"id":1}}')).toEqual({
      name: 'payment.recorded',
      data: { id: 1 },
    });
    expect(parseEvent('not json')).toBeNull();
    expect(parseEvent('{"data":1}')).toBeNull();
    expect(parseEvent(undefined)).toBeNull();
  });
});
