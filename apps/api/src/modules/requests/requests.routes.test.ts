// Proves the request routes guard and validate before any rule runs. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { RequestsService } from './requests.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator' };

function build(merged = false) {
  const logged = { request: { id: 1 } as never, merged };
  const service: RequestsService = {
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20, pages: 0 })),
    logMissedCall: vi.fn(async () => logged),
    log: vi.fn(async () => logged),
    callBack: vi.fn(async () => ({ id: 1 }) as never),
    offerStrawReaper: vi.fn(async () => ({ request: { id: 1 } as never, created: merged === false })),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    requests: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('who may use the inbox', () => {
  it.each([
    [undefined, 401],
    [3, 403],
    [1, 200],
    [2, 200],
  ])('user %s gets %i', async (userId, status) => {
    const req = request(build().app).get('/api/requests');
    expect((await (userId ? req.set('Cookie', as(userId)) : req)).status).toBe(status);
  });

  it('shows new requests and never lets them be cached', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/requests').set('Cookie', as(2));
    expect(service.list).toHaveBeenCalledWith({ page: 1, pageSize: 20, status: 'new' });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('POST /requests/missed-call', () => {
  const post = (app: ReturnType<typeof build>['app'], body: object) =>
    request(app).post('/api/requests/missed-call').set('Cookie', as(2)).send(body);

  it('answers 201 when a new request started', async () => {
    expect((await post(build(false).app, { phone: '9811111111' })).status).toBe(201);
  });

  it('answers 200 when the call joined the caller’s open request', async () => {
    expect((await post(build(true).app, { phone: '9811111111' })).status).toBe(200);
  });

  it('names the wrong field', async () => {
    const res = await post(build().app, { phone: '12345' });
    expect(res.status).toBe(400);
    expect(res.body.fields.phone).toBeDefined();
  });

  it('keeps an operator away from the service', async () => {
    const { app, service } = build();
    await request(app).post('/api/requests/missed-call').set('Cookie', as(3)).send({ phone: '9811111111' });
    expect(service.logMissedCall).not.toHaveBeenCalled();
  });
});

describe('POST /requests', () => {
  it('refuses a channel staff cannot type in', async () => {
    const res = await request(build().app)
      .post('/api/requests')
      .set('Cookie', as(2))
      .send({ channel: 'missed_call', callerPhone: '9811111111' });
    expect(res.status).toBe(400);
    expect(res.body.fields.channel).toBeDefined();
  });
});

describe('POST /requests/:id/call-back', () => {
  it('passes the signed-in user, never one from the body', async () => {
    const { app, service } = build();
    await request(app)
      .post('/api/requests/7/call-back')
      .set('Cookie', as(2))
      .send({ fullName: 'Ramesh Patel', villageId: 4, userId: 99 });
    expect(service.callBack).toHaveBeenCalledWith(7, 2, { fullName: 'Ramesh Patel', villageId: 4 });
  });

  it('refuses a name without a village', async () => {
    const res = await request(build().app)
      .post('/api/requests/7/call-back')
      .set('Cookie', as(2))
      .send({ fullName: 'Ramesh Patel' });
    expect(res.status).toBe(400);
  });
});

describe('POST /requests/straw-reaper-offer', () => {
  it('answers 201 for a new follow-up and 200 when the harvest already had one', async () => {
    const send = (app: ReturnType<typeof build>['app']) =>
      request(app).post('/api/requests/straw-reaper-offer').set('Cookie', as(2)).send({ bookingId: 9 });
    expect((await send(build(false).app)).status).toBe(201);
    expect((await send(build(true).app)).status).toBe(200);
  });

  it('refuses a booking id that is not a number before the service runs', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/requests/straw-reaper-offer')
      .set('Cookie', as(2))
      .send({ bookingId: 'abc' });
    expect(res.status).toBe(400);
    expect(service.offerStrawReaper).not.toHaveBeenCalled();
  });
});
