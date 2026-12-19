// Proves the outbox: templates are filled in the farmer's language, a message with a missing value is never
// queued, the same dedupe key queues once, lists page without skipping, and a message is handled only once.

import { describe, expect, it, vi } from 'vitest';
import { decodeCursor } from '../../lib/cursor.ts';
import type { OutboxRow, OutboxStore } from './outbox.queries.ts';
import { OUTBOX_CHANGED, createOutboxService, renderTemplate } from './outbox.service.ts';

const HINDI = 'नमस्ते {farmer_name} जी, आपकी {service_name} बुकिंग पक्की है। तारीख {date}।';

function row(id: number): OutboxRow {
  return {
    id,
    toPhone: '9811111111',
    templateCode: 'booking_confirmed',
    language: 'hi',
    body: 'x',
    status: 'queued',
    createdAt: '2026-12-19T10:00:00.000Z',
    sentAt: null,
    cursorAt: `2026-12-19 15:30:${String(id).padStart(2, '0')}+05:30`,
  };
}

function fakeStore(overrides: Partial<OutboxStore> = {}) {
  const inserted: string[] = [];
  const used = new Set<string>();
  const store: OutboxStore = {
    findTemplate: async (code, language) =>
      code === 'booking_confirmed' && language === 'hi' ? HINDI : undefined,
    insert: async (message) => {
      if (message.dedupeKey && used.has(message.dedupeKey)) return undefined;
      if (message.dedupeKey) used.add(message.dedupeKey);
      inserted.push(message.body);
      return inserted.length;
    },
    list: async () => [],
    finish: async (id) => id === 1,
    exists: async (id) => id <= 2,
    ...overrides,
  };
  return { store, inserted };
}

const params = { farmer_name: 'रमेश', service_name: 'ट्रैक्टर', date: '20 दिसंबर' };
const request = { toPhone: '9811111111', templateCode: 'booking_confirmed', language: 'hi' as const, params };

describe('renderTemplate', () => {
  it('fills every placeholder, Hindi included', () => {
    expect(renderTemplate(HINDI, params)).toBe('नमस्ते रमेश जी, आपकी ट्रैक्टर बुकिंग पक्की है। तारीख 20 दिसंबर।');
  });

  it('writes numbers as text and uses a value twice', () => {
    expect(renderTemplate('{n} और {n}', { n: 3.5 })).toBe('3.5 और 3.5');
  });

  it('refuses to leave a placeholder in a message, and names what is missing', () => {
    expect(() => renderTemplate(HINDI, { farmer_name: 'रमेश' })).toThrowError('service_name, date');
  });
});

describe('queue', () => {
  it('queues the filled-in message and announces it', async () => {
    const { store, inserted } = fakeStore();
    const notify = vi.fn(async () => {});
    expect(await createOutboxService(store, notify).queue(request)).toEqual({ id: 1, created: true });
    expect(inserted[0]).toContain('रमेश जी');
    expect(notify).toHaveBeenCalledWith({ name: OUTBOX_CHANGED, data: { id: 1 } });
  });

  it('stays silent inside a transaction until the caller announces after the commit', async () => {
    const { store } = fakeStore();
    const notify = vi.fn(async () => {});
    const service = createOutboxService(store, notify);
    const queued = await service.queue(request, { announce: false });
    expect(notify).not.toHaveBeenCalled();
    await service.announceChanged(queued.id);
    expect(notify).toHaveBeenCalledWith({ name: OUTBOX_CHANGED, data: { id: 1 } });
  });

  it('queues one message for one dedupe key, however often it is asked', async () => {
    const { store, inserted } = fakeStore();
    const service = createOutboxService(store, async () => {});
    const first = await service.queue({ ...request, dedupeKey: 'booking:9' });
    const second = await service.queue({ ...request, dedupeKey: 'booking:9' });
    expect([first.created, second.created]).toEqual([true, false]);
    expect(second.id).toBeNull();
    expect(inserted).toHaveLength(1);
  });

  it('does not announce a duplicate', async () => {
    const notify = vi.fn(async () => {});
    const service = createOutboxService(fakeStore().store, notify);
    await service.queue({ ...request, dedupeKey: 'k' });
    await service.queue({ ...request, dedupeKey: 'k' });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('queues nothing when a value is missing', async () => {
    const { store, inserted } = fakeStore();
    await expect(
      createOutboxService(store, async () => {}).queue({ ...request, params: {} }),
    ).rejects.toThrowError('needs a value');
    expect(inserted).toHaveLength(0);
  });

  it('fails loudly for a template that does not exist in that language', async () => {
    const service = createOutboxService(fakeStore().store, async () => {});
    await expect(service.queue({ ...request, language: 'en' })).rejects.toThrowError(
      'No en message template',
    );
  });

  it('still reports success when the announcement is lost', async () => {
    const service = createOutboxService(fakeStore().store, async () => {
      throw new Error('connection lost');
    });
    expect((await service.queue(request)).created).toBe(true);
  });
});

describe('list', () => {
  it('answers a malformed cursor with 400 before any query, not a database error', async () => {
    const list = vi.fn(async () => []);
    const service = createOutboxService(fakeStore({ list }).store, async () => {});
    const cursor = Buffer.from(JSON.stringify(['not-a-timestamp', 1])).toString('base64url');
    await expect(service.list({ status: 'queued', limit: 20, cursor })).rejects.toMatchObject({
      status: 400,
      code: 'BAD_CURSOR',
    });
    expect(list).not.toHaveBeenCalled();
  });

  it('sends one page and a cursor that continues after its last row', async () => {
    const store = fakeStore({ list: async () => [row(5), row(4), row(3)] }).store;
    const page = await createOutboxService(store, async () => {}).list({ status: 'queued', limit: 2 });
    expect(page.items.map((item) => item.id)).toEqual([5, 4]);
    expect(decodeCursor(page.nextCursor ?? undefined)).toEqual({ at: row(4).cursorAt, id: 4 });
    expect(page.items[0]).not.toHaveProperty('cursorAt');
  });

  it('has no cursor on the last page', async () => {
    const store = fakeStore({ list: async () => [row(2), row(1)] }).store;
    expect(
      (await createOutboxService(store, async () => {}).list({ status: 'queued', limit: 2 })).nextCursor,
    ).toBeNull();
  });

  it('hands the decoded cursor to the store', async () => {
    const list = vi.fn(async () => []);
    const cursor = Buffer.from(JSON.stringify([row(4).cursorAt, 4])).toString('base64url');
    await createOutboxService(fakeStore({ list }).store, async () => {}).list({
      status: 'sent',
      limit: 20,
      cursor,
    });
    expect(list).toHaveBeenCalledWith('sent', 20, { at: row(4).cursorAt, id: 4 });
  });
});

describe('marking a message', () => {
  it('marks a queued message sent and announces it', async () => {
    const notify = vi.fn(async () => {});
    await createOutboxService(fakeStore().store, notify).markSent(1);
    expect(notify).toHaveBeenCalledWith({ name: OUTBOX_CHANGED, data: { id: 1 } });
  });

  it('answers 404 for a message that does not exist', async () => {
    await expect(createOutboxService(fakeStore().store, async () => {}).markSent(9)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('answers 409 for a message that was already handled', async () => {
    await expect(createOutboxService(fakeStore().store, async () => {}).markFailed(2)).rejects.toMatchObject({
      status: 409,
      code: 'OUTBOX_HANDLED',
    });
  });
});
