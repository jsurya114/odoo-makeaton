// Proves the outbox routes guard and validate before any rule runs. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { OutboxService } from './outbox.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator' };

function build() {
  const service: OutboxService = {
    queue: vi.fn(async () => ({ id: 1, created: true })),
    list: vi.fn(async () => ({ items: [], nextCursor: null })),
    markSent: vi.fn(async () => {}),
    markFailed: vi.fn(async () => {}),
    announceChanged: vi.fn(async () => {}),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    outbox: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('outbox routes', () => {
  it.each([
    [undefined, 401],
    [3, 403],
    [1, 200],
    [2, 200],
  ])('user %s gets %i', async (userId, status) => {
    const req = request(build().app).get('/api/outbox');
    expect((await (userId ? req.set('Cookie', as(userId)) : req)).status).toBe(status);
  });

  it('lists the queued messages unless asked otherwise, and never lets them be cached', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/outbox').set('Cookie', as(2));
    expect(service.list).toHaveBeenCalledWith({ limit: 20, status: 'queued' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it.each(['status=deleted', 'limit=101', 'limit=0'])('refuses ?%s', async (query) => {
    expect((await request(build().app).get(`/api/outbox?${query}`).set('Cookie', as(2))).status).toBe(400);
  });

  it('marks a message sent with 204, and failed with 204', async () => {
    const { app, service } = build();
    expect((await request(app).post('/api/outbox/7/sent').set('Cookie', as(2))).status).toBe(204);
    expect((await request(app).post('/api/outbox/8/failed').set('Cookie', as(2))).status).toBe(204);
    expect(service.markSent).toHaveBeenCalledWith(7);
    expect(service.markFailed).toHaveBeenCalledWith(8);
  });

  it('keeps an operator away from the service', async () => {
    const { app, service } = build();
    await request(app).post('/api/outbox/7/sent').set('Cookie', as(3));
    expect(service.markSent).not.toHaveBeenCalled();
  });

  it('refuses an id that is not a number', async () => {
    expect((await request(build().app).post('/api/outbox/abc/sent').set('Cookie', as(2))).status).toBe(400);
  });
});
