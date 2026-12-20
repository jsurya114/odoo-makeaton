// Proves the portal routes guard and validate before any rule runs: only a farmer opens /my, only the office gives
// a login, and sign-up is limited. The service is a fake, so no database is needed.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { FarmerPortalService } from './farmer-portal.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner', 5: 'farmer' };
const signup = { fullName: 'Asha Patel', phone: '9811111111', villageId: 4 };

function build() {
  const page = { items: [], total: 0, page: 1, pageSize: 20, pages: 0 };
  const service: FarmerPortalService = {
    signUp: vi.fn(async () => {}),
    access: vi.fn(async () => ({ status: 'none' as const, since: null })),
    giveAccess: vi.fn(async () => ({ status: 'active' as const, since: '2026-12-20T00:00:00.000Z' })),
    profile: vi.fn(async () => ({ id: 7 }) as never),
    listFields: vi.fn(async () => page),
    addField: vi.fn(async () => ({ id: 1 }) as never),
    listBookings: vi.fn(async () => page),
    getBooking: vi.fn(async () => ({ id: 1 }) as never),
    book: vi.fn(async () => ({ id: 1 }) as never),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    farmerPortal: { service, signupLimiter: createRateLimiter(2, 60_000) },
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('who may use the portal', () => {
  it.each([
    [undefined, 401],
    [1, 403],
    [2, 403],
    [3, 403],
    [4, 403],
    [5, 200],
  ])('user %s gets %i', async (userId, status) => {
    const req = request(build().app).get('/api/my');
    expect((await (userId ? req.set('Cookie', as(userId)) : req)).status).toBe(status);
  });

  it('lets only the office give a login', async () => {
    const { app, service } = build();
    const give = (userId: number) =>
      request(app).post('/api/farmers/7/access').set('Cookie', as(userId)).send({ pin: '246810' });
    expect((await give(5)).status).toBe(403);
    expect((await give(3)).status).toBe(403);
    expect((await give(2)).status).toBe(200);
    expect(service.giveAccess).toHaveBeenCalledExactlyOnceWith(7, '246810', 2);
  });

  it('never lets a browser or proxy keep a farmer’s records', async () => {
    const res = await request(build().app).get('/api/my/bookings').set('Cookie', as(5));
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('sign up', () => {
  it('only sends a request: no session, and a PIN in the body is ignored', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/auth/farmer-signup')
      .send({ ...signup, pin: '246810' });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ status: 'waiting' });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(service.signUp).toHaveBeenCalledWith(expect.not.objectContaining({ pin: expect.anything() }));
  });

  it('refuses a short PIN from the office beside its field', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/farmers/7/access').set('Cookie', as(2)).send({ pin: '1234' });
    expect(res.status).toBe(400);
    expect(res.body.fields.pin).toBeDefined();
    expect(service.giveAccess).not.toHaveBeenCalled();
  });

  it('limits sign-ups from one address', async () => {
    const { app } = build();
    await request(app).post('/api/auth/farmer-signup').send(signup);
    await request(app).post('/api/auth/farmer-signup').send(signup);
    const res = await request(app).post('/api/auth/farmer-signup').send(signup);
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});

describe('booking', () => {
  it('ignores a farmer id or a slot in the body', async () => {
    const { app, service } = build();
    const wanted = { fieldId: 1, serviceId: 2, preferredDate: '2026-12-21', estimatedQuantity: 3 };
    const res = await request(app)
      .post('/api/my/bookings')
      .set('Cookie', as(5))
      .send({ ...wanted, farmerId: 99, slot: { startsAt: '2026-12-21T06:00:00+05:30', hours: 3 } });
    expect(res.status).toBe(201);
    expect(service.book).toHaveBeenCalledWith(5, wanted);
  });
});
