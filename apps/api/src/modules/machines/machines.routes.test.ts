// Proves the machinery routes guard and validate before any rule runs. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { MachinesService } from './machines.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator' };

function build() {
  const service: MachinesService = {
    listTypes: vi.fn(async () => []),
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20, pages: 0 })),
    get: vi.fn(async () => ({ id: 9 }) as never),
    create: vi.fn(async () => ({ id: 9 }) as never),
    update: vi.fn(async () => ({ id: 9 }) as never),
    recordService: vi.fn(async () => ({ id: 9 }) as never),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    machines: service,
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;

describe('who may call what', () => {
  it.each([
    ['get', '/api/machines'],
    ['get', '/api/machine-types'],
    ['get', '/api/machines/9'],
    ['post', '/api/machines'],
    ['patch', '/api/machines/9'],
    ['post', '/api/machines/9/service'],
  ] as const)('%s %s: anonymous 401, operator 403, staff and owner pass the guard', async (method, path) => {
    const { app } = build();
    expect((await request(app)[method](path).send({})).status).toBe(401);
    expect((await request(app)[method](path).set('Cookie', as(3)).send({})).status).toBe(403);
    for (const userId of [1, 2])
      expect((await request(app)[method](path).set('Cookie', as(userId)).send({})).status).not.toBe(403);
  });

  it('never lets a browser or proxy keep the fleet', async () => {
    const res = await request(build().app).get('/api/machines').set('Cookie', as(2));
    expect(res.headers['cache-control']).toContain('no-store');
  });
});

describe('POST /machines validation', () => {
  it('names each missing field', async () => {
    const res = await request(build().app).post('/api/machines').set('Cookie', as(2)).send({});
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields)).toEqual(expect.arrayContaining(['code', 'machineTypeId']));
  });

  it('reads blank optional boxes as not given and tidies the code', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/machines').set('Cookie', as(2)).send({
      code: ' tr-09 ',
      machineTypeId: '1',
      makeModel: '',
      engineHours: '',
      serviceIntervalHours: '200',
    });
    expect(res.status).toBe(201);
    expect(service.create).toHaveBeenCalledWith({
      code: 'TR-09',
      machineTypeId: 1,
      serviceIntervalHours: 200,
    });
  });

  it('refuses a last service after the meter', async () => {
    const res = await request(build().app)
      .post('/api/machines')
      .set('Cookie', as(2))
      .send({ code: 'TR-09', machineTypeId: 1, engineHours: '100.0', lastServiceEngineHours: '150.0' });
    expect(res.status).toBe(400);
    expect(res.body.fields.lastServiceEngineHours).toBe('The last service cannot be after the meter reading');
  });

  it.each([['0'], ['-5'], ['2.5'], ['abc'], ['5001']])('refuses a service interval of %s', async (value) => {
    const res = await request(build().app)
      .post('/api/machines')
      .set('Cookie', as(2))
      .send({ code: 'TR-09', machineTypeId: 1, serviceIntervalHours: value });
    expect(res.status).toBe(400);
    expect(res.body.fields.serviceIntervalHours).toBeTruthy();
  });

  it('refuses a code with spaces or symbols', async () => {
    const res = await request(build().app)
      .post('/api/machines')
      .set('Cookie', as(2))
      .send({ code: 'TR 09!', machineTypeId: 1 });
    expect(res.status).toBe(400);
    expect(res.body.fields.code).toBeTruthy();
  });
});

describe('PATCH /machines/:id', () => {
  it('reads an empty interval box as "back to the type\'s interval"', async () => {
    const { app, service } = build();
    await request(app)
      .patch('/api/machines/9')
      .set('Cookie', as(2))
      .send({ serviceIntervalHours: '', makeModel: 'Mahindra 475' });
    expect(service.update).toHaveBeenCalledWith(9, { serviceIntervalHours: null, makeModel: 'Mahindra 475' });
  });
});

describe('POST /machines/:id/service', () => {
  it('passes the signed-in user, never one from the body', async () => {
    const { app, service } = build();
    await request(app)
      .post('/api/machines/9/service')
      .set('Cookie', as(2))
      .send({ engineHours: '249.5', reportedBy: 99 });
    expect(service.recordService).toHaveBeenCalledWith(9, { engineHours: '249.5' }, 2);
  });

  it('refuses a reading that is not a meter reading', async () => {
    const res = await request(build().app)
      .post('/api/machines/9/service')
      .set('Cookie', as(2))
      .send({ engineHours: '12.55' });
    expect(res.status).toBe(400);
    expect(res.body.fields.engineHours).toBeTruthy();
  });
});
