// Proves the machine routes guard and validate before any rule runs. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { MaintenanceService } from './maintenance.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator' };

function build() {
  const service: MaintenanceService = {
    listServiceDue: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20, pages: 0 })),
    reportBreakdown: vi.fn(async () => ({ maintenanceEventId: 7 }) as never),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    maintenance: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;
const breakdown = { description: 'Thresher belt snapped', expectedBackAt: '2026-12-20T18:00:00+05:30' };

describe('who may use the workshop', () => {
  it.each([
    [undefined, 401],
    [3, 403],
    [1, 200],
    [2, 200],
  ])('user %s gets %i', async (userId, status) => {
    const req = request(build().app).get('/api/machines/service-due');
    expect((await (userId ? req.set('Cookie', as(userId)) : req)).status).toBe(status);
  });
});

describe('GET /machines/service-due', () => {
  it('reads dueOnly from the query string and is never cached', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/machines/service-due?dueOnly=true').set('Cookie', as(2));
    expect(service.listServiceDue).toHaveBeenCalledWith({ page: 1, pageSize: 20, dueOnly: true });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('refuses a dueOnly that is not true or false', async () => {
    const res = await request(build().app).get('/api/machines/service-due?dueOnly=yes').set('Cookie', as(2));
    expect(res.status).toBe(400);
  });
});

describe('POST /machines/:id/breakdowns', () => {
  it('answers 201 and records who reported it from the sign-in', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/machines/9/breakdowns').set('Cookie', as(2)).send(breakdown);
    expect(res.status).toBe(201);
    expect(service.reportBreakdown).toHaveBeenCalledWith(9, breakdown, 2);
  });

  it('needs the mechanic’s name and phone together', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/machines/9/breakdowns')
      .set('Cookie', as(2))
      .send({ ...breakdown, mechanicName: 'Rafiq' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('mechanicPhone');
    expect(service.reportBreakdown).not.toHaveBeenCalled();
  });

  it('needs a description', async () => {
    const res = await request(build().app)
      .post('/api/machines/9/breakdowns')
      .set('Cookie', as(2))
      .send({ expectedBackAt: breakdown.expectedBackAt });
    expect(res.status).toBe(400);
  });
});
