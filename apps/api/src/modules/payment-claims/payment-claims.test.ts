// Proves who may report and check payments, and what each answer says, without a database: the store is a fake.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { PaymentClaim } from '@dharti/shared';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { InvoiceRecord } from '../billing/invoices.queries.ts';
import type { PaymentClaimsStore } from './payment-claims.queries.ts';
import { createPaymentClaimsService } from './payment-claims.service.ts';

const secret = 'test-secret-with-enough-length-32chars';
const roles: Record<number, string> = { 1: 'owner', 2: 'staff', 3: 'operator', 4: 'partner', 5: 'farmer' };
const FARMER = 7;
const claim: PaymentClaim = {
  id: 1,
  farmerId: FARMER,
  farmerName: 'Asha Patel',
  farmerPhone: '9811111111',
  amount: '3500.00',
  reference: 'UTR123456',
  status: 'pending',
  submittedAt: '2026-12-20T00:00:00.000Z',
  reviewedAt: null,
  reviewedByName: null,
  rejectReason: null,
};
const invoice = (overrides: Partial<InvoiceRecord> = {}) =>
  ({ id: 3, farmerId: FARMER, isVoid: false, total: '3500.00', lines: [], ...overrides }) as InvoiceRecord;

function build(overrides: Partial<PaymentClaimsStore> = {}, bill: InvoiceRecord | undefined = invoice()) {
  const store: PaymentClaimsStore = {
    findDue: vi.fn(async () => ({ balanceDue: '3500.00', pending: '0.00', payable: '3500.00' })),
    submit: vi.fn(async () => ({ outcome: 'saved' as const, id: 1 })),
    list: vi.fn(async () => [claim]),
    count: vi.fn(async () => 1),
    find: vi.fn(async () => claim),
    accept: vi.fn(async () => ({
      outcome: 'accepted' as const,
      farmerId: FARMER,
      paymentId: 40,
      added: true,
    })),
    reject: vi.fn(async () => ({ outcome: 'rejected' as const, farmerId: FARMER })),
    ...overrides,
  };
  const notify = vi.fn(async () => {});
  const app = createApp({
    secret,
    secureCookie: false,
    findUser: async () => undefined,
    loadUser: async (id) => (roles[id] ? { id, role: roles[id]!, isActive: true } : undefined),
    limiter: createRateLimiter(5, 60_000),
    accountLimiter: createRateLimiter(20, 60_000),
    hub: createEventHub(),
    paymentClaims: createPaymentClaimsService({
      store,
      findFarmerId: async (userId) => (userId === 5 ? FARMER : undefined),
      findInvoice: async () => bill,
      notify,
    }),
  });
  const agent = request(app);
  const send = (method: 'get' | 'post', path: string, userId: number, body?: object) =>
    agent[method](`/api${path}`)
      .set('Cookie', `${AUTH_COOKIE}=${signSession(userId, secret)}`)
      .send(body);
  return { store, notify, send };
}
const paid = { amount: '3500', reference: 'UTR123456' };

describe('who may do what', () => {
  it('lets only a farmer report, and only the office check', async () => {
    const { send } = build();
    for (const id of [1, 2, 3, 4]) expect((await send('post', '/my/payments', id, paid)).status).toBe(403);
    expect((await send('post', '/my/payments', 5, paid)).status).toBe(201);
    for (const id of [3, 4, 5]) {
      expect((await send('get', '/payment-claims', id)).status).toBe(403);
      expect((await send('post', '/payment-claims/1/accept', id)).status).toBe(403);
      expect((await send('post', '/payment-claims/1/reject', id, { reason: 'No money' })).status).toBe(403);
    }
    for (const id of [1, 2]) expect((await send('post', '/payment-claims/1/accept', id)).status).toBe(200);
  });

  it('lists only the farmer’s own payments to a farmer', async () => {
    const { send, store } = build();
    await send('get', '/my/payments?farmerId=99', 5);
    expect(vi.mocked(store.list).mock.calls[0]?.[0]).toEqual({ farmerId: FARMER, status: undefined });
  });
});

describe('the farmer’s bill', () => {
  it('shows their own bill, and nothing of another farmer’s or a void one', async () => {
    expect((await build().send('get', '/my/invoices/3', 5)).body.total).toBe('3500.00');
    for (const bill of [invoice({ farmerId: 8 }), invoice({ isVoid: true })])
      expect((await build({}, bill).send('get', '/my/invoices/3', 5)).status).toBe(404);
  });
});

describe('reporting', () => {
  it('reads a reference typed with spaces and small letters as the same reference', async () => {
    const { send, store } = build();
    await send('post', '/my/payments', 5, { amount: '3500', reference: ' utr 123 456 ' });
    expect(store.submit).toHaveBeenCalledWith(FARMER, { amount: '3500', reference: 'UTR123456' });
  });

  it.each([
    [{ amount: '0', reference: 'UTR123456' }, 'amount'],
    [{ amount: '10.555', reference: 'UTR123456' }, 'amount'],
    [{ amount: '10', reference: '' }, 'reference'],
    [{ amount: '10', reference: 'abc' }, 'reference'],
  ])('refuses %j beside its field', async (body, field) => {
    const { send, store } = build();
    const res = await send('post', '/my/payments', 5, body);
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeDefined();
    expect(store.submit).not.toHaveBeenCalled();
  });

  it('says what is left to pay when the amount is too much, and refuses a used reference', async () => {
    const tooMuch = await build({
      submit: async () => ({ outcome: 'too_much', payable: '500.00' }),
    }).send('post', '/my/payments', 5, paid);
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.fields.amount).toContain('500.00');
    const used = await build({ submit: async () => ({ outcome: 'used' }) }).send(
      'post',
      '/my/payments',
      5,
      paid,
    );
    expect(used.status).toBe(409);
    expect(used.body.code).toBe('REFERENCE_USED');
  });
});

describe('checking', () => {
  it('announces a payment only when one is accepted', async () => {
    const recorded = expect.objectContaining({ name: 'payment.recorded' });
    const yes = build();
    await yes.send('post', '/payment-claims/1/accept', 2);
    expect(yes.notify).toHaveBeenCalledWith(recorded);
    const no = build();
    await no.send('post', '/payment-claims/1/reject', 2, { reason: 'No such transfer' });
    expect(no.store.reject).toHaveBeenCalledWith(1, 'No such transfer', 2);
    expect(no.notify).not.toHaveBeenCalledWith(recorded);
    const linked = { outcome: 'accepted' as const, farmerId: FARMER, paymentId: 40, added: false };
    const known = build({ accept: async () => linked });
    expect((await known.send('post', '/payment-claims/1/accept', 2)).status).toBe(200);
    expect(known.notify).not.toHaveBeenCalledWith(recorded);
  });

  it('says what is already recorded when the report does not match it', async () => {
    const { send } = build({
      accept: async () => ({ outcome: 'recorded_differently', amount: '50.00', farmerName: 'Ramesh' }),
    });
    const res = await send('post', '/payment-claims/1/accept', 2);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      code: 'RECORDED_DIFFERENTLY',
      error: expect.stringContaining('₹50.00 for Ramesh'),
    });
  });

  it('needs a reason to reject', async () => {
    const { send, store } = build();
    const res = await send('post', '/payment-claims/1/reject', 2, { reason: ' ' });
    expect(res.body.fields.reason).toBeDefined();
    expect(store.reject).not.toHaveBeenCalled();
  });

  it('refuses a claim that was already checked or does not exist', async () => {
    const reviewed = build({ accept: async () => ({ outcome: 'reviewed' }) });
    const answer = await reviewed.send('post', '/payment-claims/1/accept', 2);
    expect([answer.status, answer.body.code]).toEqual([409, 'ALREADY_REVIEWED']);
    const missing = build({ reject: async () => ({ outcome: 'not_found' }) });
    expect((await missing.send('post', '/payment-claims/9/reject', 2, { reason: 'Wrong one' })).status).toBe(
      404,
    );
  });
});
