// Proves who may make links (the owner only) and that a shared report needs no sign-in, is never cached and
// never leaks its address. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { SharesService } from './shares.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner' };
const TOKEN = '6f1c2d3e-0000-4000-8000-000000000001';
const page = { items: [], total: 0, page: 1, pageSize: 20, pages: 0 };

function build() {
  const service: SharesService = {
    create: vi.fn(async () => ({ token: TOKEN }) as never),
    list: vi.fn(async () => page),
    revoke: vi.fn(async () => undefined),
    view: vi.fn(async () => ({ report: 'owner_summary', expiresAt: '', summary: null }) as never),
    machines: vi.fn(async () => page),
    dues: vi.fn(async () => page),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    shares: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('the owner manages links', () => {
  it.each([
    ['get', '/api/dashboard/shares'],
    ['post', '/api/dashboard/shares'],
    ['delete', `/api/dashboard/shares/${TOKEN}`],
  ] as const)('%s %s: owner only', async (method, path) => {
    const { app } = build();
    expect((await request(app)[method](path).send({ days: 7 })).status).toBe(401);
    for (const userId of [2, 3, 4])
      expect((await request(app)[method](path).set('Cookie', as(userId)).send({ days: 7 })).status).toBe(403);
    expect((await request(app)[method](path).set('Cookie', as(1)).send({ days: 7 })).status).not.toBe(403);
  });

  it('makes a link for the signed-in owner', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/dashboard/shares').set('Cookie', as(1)).send({ days: '7' });
    expect(res.status).toBe(201);
    expect(service.create).toHaveBeenCalledWith({ report: 'owner_summary', days: 7 }, 1);
  });
});

describe('anyone with the link reads it', () => {
  it.each([`/api/shared/${TOKEN}`, `/api/shared/${TOKEN}/machines`, `/api/shared/${TOKEN}/dues`])(
    '%s needs no sign-in, is not cached and sends no referrer',
    async (path) => {
      const res = await request(build().app).get(path);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
    },
  );

  it('answers the same 404 for something that is not a token, without asking the service', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/shared/not-a-token');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('LINK_NOT_FOUND');
    expect(service.view).not.toHaveBeenCalled();
  });
});
