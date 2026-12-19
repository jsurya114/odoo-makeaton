// Proves the village routes guard and validate before any rule runs: who may search the map or save a
// village, what bad input gets, and that a reused village answers 200 instead of 201.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { VillagesService } from './villages.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner' };
const hatod = { id: 41, name: 'Hatod', nameHi: null, districtName: 'Indore' };
const body = { name: 'Hatod', districtId: 1, latitude: 22.796, longitude: 75.737 };

function build(created = true) {
  const service: VillagesService = {
    lookup: vi.fn(async () => ({ available: true, items: [] })),
    add: vi.fn(async () => ({ village: hatod, created })),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    villages: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('who may search the map and save a village', () => {
  it('asks for a sign-in', async () => {
    expect((await request(build().app).get('/api/villages/lookup?q=hat')).status).toBe(401);
  });

  it.each([
    [1, 200],
    [2, 200],
    [3, 403],
    [4, 403],
  ])('user %i gets %i from the map search', async (userId, status) => {
    const res = await request(build().app).get('/api/villages/lookup?q=hat').set('Cookie', as(userId));
    expect(res.status).toBe(status);
  });

  it('keeps an operator from saving a village', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/villages').set('Cookie', as(3)).send(body);
    expect(res.status).toBe(403);
    expect(service.add).not.toHaveBeenCalled();
  });
});

describe('validation and answers', () => {
  it('passes the trimmed search to the service and is never cached', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/villages/lookup?q=%20hat%20').set('Cookie', as(2));
    expect(service.lookup).toHaveBeenCalledWith('hat');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('refuses a one-letter search', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/villages/lookup?q=h').set('Cookie', as(2));
    expect(res.status).toBe(400);
    expect(res.body.fields.q).toBeDefined();
    expect(service.lookup).not.toHaveBeenCalled();
  });

  it('answers 201 for a new village and 200 for one already saved', async () => {
    expect(
      (await request(build(true).app).post('/api/villages').set('Cookie', as(2)).send(body)).status,
    ).toBe(201);
    const reused = await request(build(false).app).post('/api/villages').set('Cookie', as(2)).send(body);
    expect(reused.status).toBe(200);
    expect(reused.body).toEqual(hatod);
  });

  it('refuses a place outside India with a field message', async () => {
    const res = await request(build().app)
      .post('/api/villages')
      .set('Cookie', as(2))
      .send({ ...body, latitude: 51.5 });
    expect(res.status).toBe(400);
    expect(res.body.fields.latitude).toBe('The village must be in India');
  });
});
