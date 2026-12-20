// Proves the sign-up routes: anyone may ask for an account but never gets a session, the answer does not depend on
// whether the phone is known, and only the owner sees and decides requests. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { SignupsService } from './signups.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner' };
const emptyPage = { items: [], total: 0, page: 1, pageSize: 20, pages: 0 };

function build(signupLimit = 5) {
  const service: SignupsService = {
    request: vi.fn(async () => undefined),
    list: vi.fn(async () => emptyPage),
    approve: vi.fn(async () => ({ id: 7 }) as never),
    reject: vi.fn(async () => ({ id: 7 }) as never),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    signups: { service, signupLimiter: createRateLimiter(signupLimit, 60_000) },
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;
const body = { fullName: 'Ravi Kumar', phone: '9000000099', role: 'operator' };

describe('POST /auth/request-access', () => {
  it('saves the request and starts no session', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/auth/request-access').send(body);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ status: 'pending' });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(service.request).toHaveBeenCalledWith(body);
  });

  it.each(['owner', 'partner', 'farmer'])('refuses to ask for the %s role', async (role) => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/auth/request-access')
      .send({ ...body, role });
    expect(res.status).toBe(400);
    expect(service.request).not.toHaveBeenCalled();
  });

  it('takes no password: a form cannot prove the phone is the sender’s', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/auth/request-access')
      .send({ ...body, password: 'chosen-by-sender' });
    expect(res.status).toBe(202);
    expect(service.request).toHaveBeenCalledWith(body);
  });

  it('limits requests per address', async () => {
    const { app, service } = build(1);
    expect((await request(app).post('/api/auth/request-access').send(body)).status).toBe(202);
    const second = await request(app).post('/api/auth/request-access').send(body);
    expect(second.status).toBe(429);
    // The refused request never reaches the service: nothing is hashed or saved.
    expect(service.request).toHaveBeenCalledTimes(1);
  });
});

describe('/signup-requests', () => {
  it('lets the owner list, approve and reject', async () => {
    const { app, service } = build();
    expect((await request(app).get('/api/signup-requests').set('Cookie', as(1))).status).toBe(200);
    const approved = await request(app)
      .post('/api/signup-requests/7/approve')
      .set('Cookie', as(1))
      .send({ password: 'owner-set-1', hourlyWage: '150' });
    expect(approved.status).toBe(200);
    expect(service.approve).toHaveBeenCalledWith(7, 1, { password: 'owner-set-1', hourlyWage: '150' });
    const rejected = await request(app)
      .post('/api/signup-requests/7/reject')
      .set('Cookie', as(1))
      .send({ reason: 'Not known to us' });
    expect(rejected.status).toBe(200);
    expect(service.reject).toHaveBeenCalledWith(7, 1, { reason: 'Not known to us' });
  });

  it.each([
    ['staff', 2],
    ['operator', 3],
    ['partner', 4],
  ])('refuses %s: only the owner decides who gets in', async (_role, id) => {
    const { app, service } = build();
    expect((await request(app).get('/api/signup-requests').set('Cookie', as(id))).status).toBe(403);
    const res = await request(app)
      .post('/api/signup-requests/7/approve')
      .set('Cookie', as(id))
      .send({ password: 'owner-set-1', hourlyWage: '150' });
    expect(res.status).toBe(403);
    expect(service.approve).not.toHaveBeenCalled();
  });

  it('refuses a visitor who is not signed in', async () => {
    const { app } = build();
    expect((await request(app).get('/api/signup-requests')).status).toBe(401);
  });

  it('refuses an approval without a password for them', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/signup-requests/7/approve')
      .set('Cookie', as(1))
      .send({ password: 'short', hourlyWage: '150' });
    expect(res.status).toBe(400);
    expect(service.approve).not.toHaveBeenCalled();
  });

  it('refuses a rejection without a reason', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/signup-requests/7/reject').set('Cookie', as(1)).send({});
    expect(res.status).toBe(400);
    expect(service.reject).not.toHaveBeenCalled();
  });
});
