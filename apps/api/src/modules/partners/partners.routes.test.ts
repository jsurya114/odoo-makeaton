// Proves the partner routes: anyone may sign up (and is signed in), a partner reaches only their own data, and only
// the owner and staff review listings and pay partners. The service is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { PartnersService } from './partners.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner' };
const emptyPage = { items: [], total: 0, page: 1, pageSize: 20, pages: 0 };

function build(signupLimit = 5) {
  const service: PartnersService = {
    signUp: vi.fn(async () => ({ id: 50, fullName: 'Mahesh', role: 'partner' })),
    listMyEquipment: vi.fn(async () => emptyPage),
    addEquipment: vi.fn(async () => ({ id: 7 }) as never),
    myWallet: vi.fn(async () => ({ earned: '0.00', paidOut: '0.00', balance: '0.00' })),
    myWalletLines: vi.fn(async () => emptyPage),
    myPayouts: vi.fn(async () => emptyPage),
    listEquipment: vi.fn(async () => emptyPage),
    approve: vi.fn(async () => ({ id: 7 }) as never),
    reject: vi.fn(async () => ({ id: 7 }) as never),
    listPartners: vi.fn(async () => emptyPage),
    recordPayout: vi.fn(async () => ({ earned: '0.00', paidOut: '0.00', balance: '0.00' })),
  };
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    partners: {
      service,
      listMachineTypes: async () => [],
      signupLimiter: createRateLimiter(signupLimit, 60_000),
    },
  });
  return { app, service };
}
const as = (userId: number) => `${AUTH_COOKIE}=${signSession(userId, secret)}`;
const signup = { fullName: 'Mahesh Patidar', phone: '9000000099', password: 'long-enough' };

describe('POST /auth/register', () => {
  it('signs the new partner in with the session cookie', async () => {
    const { app, service } = build();
    const res = await request(app).post('/api/auth/register').send(signup);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 50, fullName: 'Mahesh', role: 'partner' });
    expect(String(res.headers['set-cookie'])).toContain(`${AUTH_COOKIE}=`);
    expect(service.signUp).toHaveBeenCalledWith(signup);
  });

  it('refuses a short password before anything is saved', async () => {
    const { app, service } = build();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...signup, password: '1234' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('password');
    expect(service.signUp).not.toHaveBeenCalled();
  });

  it('stops one address making many accounts', async () => {
    const { app } = build(1);
    expect((await request(app).post('/api/auth/register').send(signup)).status).toBe(201);
    const res = await request(app).post('/api/auth/register').send(signup);
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});

describe('who may call what', () => {
  it.each([
    ['get', '/api/partner/machine-types'],
    ['get', '/api/partner/equipment'],
    ['post', '/api/partner/equipment'],
    ['get', '/api/partner/wallet'],
    ['get', '/api/partner/wallet/lines'],
    ['get', '/api/partner/payouts'],
  ] as const)('%s %s: partner only', async (method, path) => {
    const { app } = build();
    expect((await request(app)[method](path).send({})).status).toBe(401);
    for (const userId of [1, 2, 3])
      expect((await request(app)[method](path).set('Cookie', as(userId)).send({})).status).toBe(403);
    expect((await request(app)[method](path).set('Cookie', as(4)).send({})).status).not.toBe(403);
  });

  it.each([
    ['get', '/api/partner-equipment'],
    ['post', '/api/partner-equipment/7/approve'],
    ['post', '/api/partner-equipment/7/reject'],
    ['get', '/api/partners'],
    ['post', '/api/partners/4/payouts'],
  ] as const)('%s %s: owner and staff only', async (method, path) => {
    const { app } = build();
    expect((await request(app)[method](path).send({})).status).toBe(401);
    for (const userId of [3, 4])
      expect((await request(app)[method](path).set('Cookie', as(userId)).send({})).status).toBe(403);
    for (const userId of [1, 2])
      expect((await request(app)[method](path).set('Cookie', as(userId)).send({})).status).not.toBe(403);
  });

  it('never lets a browser or proxy keep a wallet', async () => {
    const res = await request(build().app).get('/api/partner/wallet').set('Cookie', as(4));
    expect(res.headers['cache-control']).toContain('no-store');
  });
});

describe('a partner reaches only their own data', () => {
  it('lists and adds equipment for the signed-in partner, whatever the request says', async () => {
    const { app, service } = build();
    await request(app).get('/api/partner/equipment?partnerId=99').set('Cookie', as(4));
    expect(service.listMyEquipment).toHaveBeenCalledWith(4, { page: 1, pageSize: 20 });
    await request(app)
      .post('/api/partner/equipment')
      .set('Cookie', as(4))
      .send({ machineTypeId: 1, makeModel: 'Swaraj 744', quantity: 1, condition: 'good', partnerId: 99 });
    expect(service.addEquipment).toHaveBeenCalledWith(4, expect.not.objectContaining({ partnerId: 99 }));
  });

  it('records the reviewer and payer as the signed-in office user', async () => {
    const { app, service } = build();
    await request(app)
      .post('/api/partner-equipment/7/approve')
      .set('Cookie', as(2))
      .send({ sharePercent: '70' });
    expect(service.approve).toHaveBeenCalledWith(7, 2, 70);
    await request(app)
      .post('/api/partners/4/payouts')
      .set('Cookie', as(1))
      .send({ amount: '500', paidOn: '2026-12-01', method: 'cash' });
    expect(service.recordPayout).toHaveBeenCalledWith(4, expect.objectContaining({ amount: '500' }), 1);
  });
});
