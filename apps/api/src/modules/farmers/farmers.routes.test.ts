// Proves the farmer routes guard and validate before any rule runs: who may call them, what bad input gets,
// and that personal data is never cached. The service is a fake, so no database is needed.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { FarmersService } from './farmers.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner' };

function fakeService(): FarmersService {
  const page = { items: [], total: 0, page: 1, pageSize: 20, pages: 0 };
  return {
    list: vi.fn(async () => page),
    profile: vi.fn(async (id: number) => ({ id }) as never),
    findIdByPhone: vi.fn(async () => undefined),
    create: vi.fn(async () => ({ id: 1 }) as never),
    update: vi.fn(async (id: number) => ({ id }) as never),
    listFields: vi.fn(async () => page),
    addField: vi.fn(async () => ({ id: 1 }) as never),
    listVillages: vi.fn(async () => page),
  };
}

function build(service = fakeService()) {
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    farmers: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('who may use the farmer book', () => {
  it('asks for a sign-in', async () => {
    expect((await request(build().app).get('/api/farmers')).status).toBe(401);
  });

  it.each([
    [1, 200],
    [2, 200],
    [3, 403],
    [4, 403],
  ])('user %i gets %i', async (userId, status) => {
    expect((await request(build().app).get('/api/farmers').set('Cookie', as(userId))).status).toBe(status);
  });

  it('keeps a refused user away from the service', async () => {
    const { app, service } = build();
    await request(app)
      .post('/api/farmers')
      .set('Cookie', as(3))
      .send({ fullName: 'A B', phone: '9811111111', villageId: 1 });
    expect(service.create).not.toHaveBeenCalled();
  });

  it('never lets a browser or proxy keep farmer data', async () => {
    const res = await request(build().app).get('/api/farmers').set('Cookie', as(2));
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('validation', () => {
  it('turns query text into numbers before the service sees it', async () => {
    const { app, service } = build();
    await request(app).get('/api/farmers?q=ram&villageId=4&page=2').set('Cookie', as(2));
    expect(service.list).toHaveBeenCalledWith({
      q: 'ram',
      villageId: 4,
      page: 2,
      pageSize: 20,
      sort: 'name',
    });
  });

  it('refuses a page size over 100', async () => {
    const res = await request(build().app).get('/api/farmers?pageSize=101').set('Cookie', as(2));
    expect(res.status).toBe(400);
    expect(res.body.fields.pageSize).toBeDefined();
  });

  it('names each wrong field when creating a farmer', async () => {
    const res = await request(build().app)
      .post('/api/farmers')
      .set('Cookie', as(2))
      .send({ fullName: '', phone: '123', villageId: 'x' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(['fullName', 'phone', 'villageId']);
  });

  it('creates with 201', async () => {
    const res = await request(build().app)
      .post('/api/farmers')
      .set('Cookie', as(2))
      .send({ fullName: 'Ramesh Patel', phone: '9811111111', villageId: 4 });
    expect(res.status).toBe(201);
  });

  it('corrects a farmer for the office, with the office user named for the audit log', async () => {
    const { app, service } = build();
    const res = await request(app)
      .patch('/api/farmers/7')
      .set('Cookie', as(2))
      .send({ fullName: ' Ramesh Patel ', phone: '9822222222' });
    expect(res.status).toBe(200);
    expect(service.update).toHaveBeenCalledWith(7, { fullName: 'Ramesh Patel', phone: '9822222222' }, 2);
  });

  it('refuses an empty change, a bad phone, and a language that does not exist', async () => {
    const { app, service } = build();
    for (const body of [{}, { phone: '12345' }, { preferredLanguage: 'fr' }, { villageId: 0 }]) {
      const res = await request(app).patch('/api/farmers/7').set('Cookie', as(1)).send(body);
      expect(res.status).toBe(400);
    }
    expect(service.update).not.toHaveBeenCalled();
  });

  it('keeps operators and partners from editing a farmer', async () => {
    const { app, service } = build();
    for (const user of [3, 4])
      expect(
        (await request(app).patch('/api/farmers/7').set('Cookie', as(user)).send({ fullName: 'X Y' })).status,
      ).toBe(403);
    expect(service.update).not.toHaveBeenCalled();
  });

  it('refuses an id in the URL that is not a number', async () => {
    expect((await request(build().app).get('/api/farmers/abc').set('Cookie', as(2))).status).toBe(400);
  });

  it('adds a field for the farmer in the URL', async () => {
    const { app, service } = build();
    const body = { villageId: 4, label: 'Near the canal', enteredArea: '12', enteredUnit: 'bigha' };
    const res = await request(app).post('/api/farmers/7/fields').set('Cookie', as(2)).send(body);
    expect(res.status).toBe(201);
    expect(service.addField).toHaveBeenCalledWith(7, body);
  });

  it('refuses a field without a size unit', async () => {
    const res = await request(build().app)
      .post('/api/farmers/7/fields')
      .set('Cookie', as(2))
      .send({ villageId: 4, label: 'A', enteredArea: '1' });
    expect(res.body.fields.enteredUnit).toBeDefined();
  });
});

describe('villages for the pickers', () => {
  it('lists village names without a sign-in, because a farmer picks theirs while signing up', async () => {
    expect((await request(build().app).get('/api/villages')).status).toBe(200);
  });

  it('passes the search and page to the service, and keeps nothing in a cache', async () => {
    const { app, service } = build();
    const res = await request(app).get('/api/villages?q=ram&page=2').set('Cookie', as(2));
    expect(service.listVillages).toHaveBeenCalledWith({ q: 'ram', page: 2, pageSize: 20 });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
