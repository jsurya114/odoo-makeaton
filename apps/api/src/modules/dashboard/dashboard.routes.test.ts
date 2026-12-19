// Proves the dashboard routes are the owner's only, are never cached, and pass on clean filters. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { DashboardService } from './dashboard.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner' };
const emptyPage = { items: [], total: 0, page: 1, pageSize: 20, pages: 0 };

function build() {
  const service: DashboardService = {
    summary: vi.fn(async () => ({}) as never),
    machines: vi.fn(async () => emptyPage),
    villageDues: vi.fn(async () => emptyPage),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    dashboard: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('who may see the dashboard', () => {
  it.each([
    [undefined, 401],
    [2, 403],
    [3, 403],
    [4, 403],
    [1, 200],
  ])('user %s gets %i', async (userId, status) => {
    const req = request(build().app).get('/api/dashboard');
    expect((await (userId ? req.set('Cookie', as(userId)) : req)).status).toBe(status);
  });
});

describe('GET /dashboard', () => {
  it('shows today by default and is never cached', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/dashboard').set('Cookie', as(1));
    expect(service.summary).toHaveBeenCalledWith({ period: 'today' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('reads a season by id', async () => {
    const { app, service } = build();
    await request(app).get('/api/dashboard?period=season&seasonId=2').set('Cookie', as(1));
    expect(service.summary).toHaveBeenCalledWith({ period: 'season', seasonId: 2 });
  });

  it('refuses a period it does not know', async () => {
    const res = await request(build().app).get('/api/dashboard?period=year').set('Cookie', as(1));
    expect(res.status).toBe(400);
  });
});

describe('GET /dashboard/machines and /dashboard/dues', () => {
  it('pages the machines and reads idleOnly', async () => {
    const { app, service } = build();
    await request(app).get('/api/dashboard/machines?period=week&idleOnly=true&page=2').set('Cookie', as(1));
    expect(service.machines).toHaveBeenCalledWith({ period: 'week', idleOnly: true, page: 2, pageSize: 20 });
  });

  it('pages the village dues', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/dashboard/dues?pageSize=5').set('Cookie', as(1));
    expect(service.villageDues).toHaveBeenCalledWith({ page: 1, pageSize: 5 });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
