// Proves reminders: the text is filled in the farmer's language, a second one on the same day is not queued,
// nobody is reminded without a reason, and only the owner and staff may send one.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@dharti/shared';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { QueueRequest } from '../outbox/outbox.service.ts';
import type { DuesToRemind, RemindersStore, ToolToRemind } from './reminders.queries.ts';
import { createRemindersService } from './reminders.service.ts';

const dues: DuesToRemind = {
  fullName: 'रमेश',
  phone: '9811111111',
  language: 'hi',
  today: '2026-12-20',
  balanceDue: '120000.50',
  isDue: true,
};
const tool: ToolToRemind = {
  fullName: 'Ramesh',
  phone: '9811111111',
  language: 'en',
  today: '2026-12-20',
  toolName: 'Battery Sprayer SPR-07',
  dueOn: '19/12/2026',
  dailyRate: '300.00',
  isLate: true,
};

function build(overrides: Partial<RemindersStore> = {}) {
  const used = new Set<string | undefined>();
  const queue = vi.fn(async ({ dedupeKey }: QueueRequest) => {
    const created = !used.has(dedupeKey);
    used.add(dedupeKey);
    return { id: created ? used.size : null, created };
  });
  const store: RemindersStore = {
    findDues: async () => dues,
    findTool: async () => tool,
    ...overrides,
  };
  return { queue, service: createRemindersService(store, { queue }) };
}

describe('dues reminder', () => {
  it('queues the balance in the farmer language, and only once that day', async () => {
    const { queue, service } = build();
    expect(await service.remindDues(4)).toEqual({ created: true });
    expect(await service.remindDues(4)).toEqual({ created: false });
    expect(queue).toHaveBeenCalledWith({
      toPhone: '9811111111',
      templateCode: 'dues_reminder',
      language: 'hi',
      params: { farmer_name: 'रमेश', balance: '1,20,000.50' },
      dedupeKey: 'dues-reminder:farmer:4:2026-12-20',
    });
  });

  it('refuses when nothing is due or the farmer is unknown', async () => {
    const paid = build({ findDues: async () => ({ ...dues, isDue: false }) });
    await expect(paid.service.remindDues(4)).rejects.toMatchObject({ status: 409, code: 'NOTHING_DUE' });
    expect(paid.queue).not.toHaveBeenCalled();
    const unknown = build({ findDues: async () => undefined });
    await expect(unknown.service.remindDues(9)).rejects.toMatchObject({ status: 404 });
  });
});

describe('late tool reminder', () => {
  it('names the tool, the day it was due and the rate', async () => {
    const { queue, service } = build();
    expect(await service.remindTool(7)).toEqual({ created: true });
    expect(queue).toHaveBeenCalledWith(
      expect.objectContaining({
        templateCode: 'tool_overdue',
        params: {
          farmer_name: 'Ramesh',
          tool_name: 'Battery Sprayer SPR-07',
          due_date: '19/12/2026',
          daily_rate: '300',
        },
        dedupeKey: 'tool-overdue:checkout:7:2026-12-20',
      }),
    );
  });

  it('refuses a tool that is back or not late yet, and an unknown checkout', async () => {
    const early = build({ findTool: async () => ({ ...tool, isLate: false }) });
    await expect(early.service.remindTool(7)).rejects.toMatchObject({ status: 409, code: 'TOOL_NOT_LATE' });
    const unknown = build({ findTool: async () => undefined });
    await expect(unknown.service.remindTool(9)).rejects.toMatchObject({ status: 404 });
  });
});

describe('reminder routes', () => {
  const secret = 'test-secret-with-enough-length-32chars';
  function postAs(role: UserRole) {
    const app = createApp({
      secret,
      secureCookie: false,
      findUser: async () => undefined,
      loadUser: async (id) => ({ id, role, isActive: true }),
      limiter: createRateLimiter(5, 60_000),
      accountLimiter: createRateLimiter(20, 60_000),
      hub: createEventHub(),
      reminders: build().service,
    });
    return (path: string) =>
      request(app)
        .post(path)
        .set('Cookie', `${AUTH_COOKIE}=${signSession(1, secret)}`);
  }

  it('answers 201 the first time and 200 after that', async () => {
    const post = postAs('staff');
    for (const path of ['/api/khata/4/reminder', '/api/tool-checkouts/7/reminder']) {
      expect((await post(path)).status).toBe(201);
      const again = await post(path);
      expect([again.status, again.body]).toEqual([200, { created: false }]);
    }
  });

  it('refuses an operator and a bad id', async () => {
    const post = postAs('operator');
    expect((await post('/api/khata/4/reminder')).status).toBe(403);
    expect((await post('/api/tool-checkouts/7/reminder')).status).toBe(403);
    expect((await postAs('staff')('/api/khata/abc/reminder')).status).toBe(400);
  });
});
