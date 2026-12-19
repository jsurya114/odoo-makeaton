// Proves the spare part routes guard and validate before any rule runs. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { PartsService } from './parts.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator' };

function build() {
  const service: PartsService = {
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20, pages: 0 })),
    recordPurchase: vi.fn(async () => ({ id: 4 }) as never),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    parts: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('GET /spare-parts', () => {
  it.each([
    [undefined, 401],
    [3, 403],
    [2, 200],
  ])('user %s gets %i', async (userId, status) => {
    const req = request(build().app).get('/api/spare-parts');
    expect((await (userId ? req.set('Cookie', as(userId)) : req)).status).toBe(status);
  });

  it('lists only parts to reorder when asked', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/spare-parts?reorderOnly=true&q=belt').set('Cookie', as(2));
    expect(res.headers['cache-control']).toContain('no-store');
    expect(service.list).toHaveBeenCalledWith({ page: 1, pageSize: 20, reorderOnly: true, q: 'belt' });
  });
});

describe('POST /spare-parts/:id/purchases', () => {
  it('answers 201 and records who received the parts from the sign-in', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/spare-parts/4/purchases')
      .set('Cookie', as(2))
      .send({ quantity: 2, unitCost: '1850.00' });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(service.recordPurchase).toHaveBeenCalledWith(4, { quantity: 2, unitCost: '1850.00' }, 2);
  });

  it.each([
    [{ quantity: 0, unitCost: '10' }, 'quantity'],
    [{ quantity: 1.5, unitCost: '10' }, 'quantity'],
    [{ quantity: 2, unitCost: '-5' }, 'unitCost'],
  ])('refuses %o', async (body, field) => {
    const { app, service } = build();
    const res = await request(app).post('/api/spare-parts/4/purchases').set('Cookie', as(2)).send(body);
    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty(field);
    expect(service.recordPurchase).not.toHaveBeenCalled();
  });
});
