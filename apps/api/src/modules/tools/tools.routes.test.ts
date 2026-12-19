// Proves tool routes validate requests and restrict operations to owner and staff sessions.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { ToolCheckoutRecord } from './tool-checkouts.queries.ts';
import { createToolCheckoutService, type ToolCheckoutRepository } from './tools.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const checkout: ToolCheckoutRecord = {
  id: 5,
  toolId: 12,
  toolCode: 'SPR-12',
  toolKind: 'battery_sprayer',
  farmerId: 34,
  farmerName: 'Ramesh',
  bookingId: null,
  checkedOutAt: '2026-12-19T12:00:00.000Z',
  dueBackAt: '2026-12-22T12:00:00.000Z',
  returnedAt: null,
  conditionOut: 'good',
  conditionIn: null,
  damageNote: null,
  dailyRate: '300.00',
  damageCharge: '0.00',
  depositAmount: '1000.00',
  depositRefunded: null,
  isOverdueNow: false,
  lateDays: 0,
  lateFee: '0.00',
  refundDue: '1000.00',
  shortfallToKhata: '0.00',
};

function build() {
  const repository: ToolCheckoutRepository = {
    findCheckoutTerms: vi.fn(async () => ({
      toolId: 12,
      rentalServiceId: 5,
      farmerGroupId: null,
      depositAmount: '1000.00',
      isActive: true,
      condition: 'good' as const,
      isTakeHome: true,
    })),
    bookingBelongsToFarmer: vi.fn(async () => true),
    createCheckout: vi.fn(async () => checkout.id),
    listCheckouts: vi.fn(async (query) => ({
      items: [checkout],
      total: 1,
      page: query.page,
      pageSize: query.pageSize,
      pages: 1,
    })),
    findSettlement: vi.fn(async () => checkout),
    returnCheckout: vi.fn(async () => undefined),
  };
  const service = createToolCheckoutService(
    repository,
    async () => '300.00',
    async () => undefined,
  );
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => {
      const role = new Map<number, string>([
        [1, 'owner'],
        [2, 'staff'],
        [3, 'operator'],
      ]).get(id);
      return role ? { id, role, isActive: true } : undefined;
    },
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    toolCheckouts: service,
  });

  return { app, repository };
}

function cookie(id: number) {
  return `${AUTH_COOKIE}=${signSession(id, secret)}`;
}

describe('tool checkout routes', () => {
  it('requires a session and limits the tools desk to owner or staff', async () => {
    const { app } = build();
    expect((await request(app).get('/api/tool-checkouts')).status).toBe(401);
    expect((await request(app).get('/api/tool-checkouts').set('Cookie', cookie(3))).status).toBe(403);
  });

  it('guards only its own paths, so operators still reach other modules', async () => {
    const { app } = build();
    expect((await request(app).get('/api/another-module').set('Cookie', cookie(3))).status).toBe(404);
  });

  it('lists paginated overdue checkouts for staff', async () => {
    const { app, repository } = build();
    const response = await request(app)
      .get('/api/tool-checkouts?page=2&pageSize=5&status=overdue')
      .set('Cookie', cookie(2));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 2, pageSize: 5, total: 1, items: [{ toolCode: 'SPR-12' }] });
    expect(repository.listCheckouts).toHaveBeenCalledWith({
      page: 2,
      pageSize: 5,
      q: undefined,
      status: 'overdue',
    });
  });

  it('validates checkout and return bodies before calling the service', async () => {
    const { app, repository } = build();
    const badCheckout = await request(app)
      .post('/api/tool-checkouts')
      .set('Cookie', cookie(1))
      .send({ toolId: 12, farmerId: 34, dueBackAt: 'tomorrow', conditionOut: 'lost' });
    expect(badCheckout.status).toBe(400);
    expect(badCheckout.body.fields.conditionOut).toBeDefined();
    expect(repository.createCheckout).not.toHaveBeenCalled();

    const badReturn = await request(app)
      .post('/api/tool-checkouts/5/return')
      .set('Cookie', cookie(1))
      .send({ conditionIn: 'damaged', damageCharge: '400.00' });
    expect(badReturn.status).toBe(400);
    expect(badReturn.body.fields.damageNote).toBeDefined();
    expect(repository.returnCheckout).not.toHaveBeenCalled();
  });

  it('creates checkouts, returns checkouts and reads settlement details', async () => {
    const { app, repository } = build();
    const created = await request(app)
      .post('/api/tool-checkouts')
      .set('Cookie', cookie(1))
      .send({ toolId: 12, farmerId: 34, dueBackAt: '2099-12-22T12:00:00Z', conditionOut: 'good' });
    expect(created.status).toBe(201);
    expect(repository.createCheckout).toHaveBeenCalled();

    const returned = await request(app)
      .post('/api/tool-checkouts/5/return')
      .set('Cookie', cookie(2))
      .send({ conditionIn: 'damaged', damageNote: 'Cracked tank', damageCharge: '400.00' });
    expect(returned.status).toBe(200);
    expect(repository.returnCheckout).toHaveBeenCalledWith(
      5,
      { conditionIn: 'damaged', damageNote: 'Cracked tank', damageCharge: '400.00' },
      2,
    );

    const settlement = await request(app).get('/api/tool-checkouts/5/settlement').set('Cookie', cookie(1));
    expect(settlement.status).toBe(200);
    expect(settlement.body).toMatchObject({
      depositAmount: '1000.00',
      lateFee: '0.00',
      refundDue: '1000.00',
    });
  });
});
