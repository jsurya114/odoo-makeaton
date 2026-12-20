// Billing API tests cover role access, shared validation and printable Hindi HTML.

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE, signSession } from '../../middleware/auth.ts';
import type { InvoiceRecord } from './invoices.queries.ts';
import { createInvoiceService } from './invoices.service.ts';
import { createKhataService } from '../khata/khata.service.ts';
import { createPaymentService } from '../payments/payments.service.ts';

const secret = 'billing-route-test-secret-with-32-chars';
const invoice: InvoiceRecord = {
  id: 7,
  invoiceNo: 'DAR/2026-27/000007',
  farmerId: 3,
  farmerName: '<Ramesh>',
  farmerPhone: '9000000001',
  farmerLanguage: 'hi',
  issuedOn: '2026-12-19',
  dueOn: '2026-12-26',
  taxNote: 'Hire of agricultural machinery: no GST charged',
  isVoid: false,
  total: '1000.00',
  lines: [
    {
      id: 1,
      jobCardId: 9,
      description: '<Tractor>',
      quantity: '1.00',
      unit: 'hour',
      rate: '1000.00',
      amount: '1000.00',
    },
  ],
};

function build() {
  const invoiceRepository = {
    create: vi.fn(async () => invoice),
    get: vi.fn(async () => invoice),
    list: vi.fn(async () => ({ items: [invoice], total: 1, page: 1, pageSize: 20, pages: 1 })),
  };
  const paymentRepository = {
    create: vi.fn(async () => ({
      id: 2,
      farmerId: 3,
      farmerName: 'Ramesh',
      amount: '250.00',
      method: 'cash',
      reference: null,
      receivedAt: '2026-12-19T12:00:00.000Z',
      receivedByName: 'Staff',
    })),
    list: vi.fn(async () => ({ items: [], nextCursor: null })),
  };
  const khataRepository = {
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20, pages: 0 })),
    get: vi.fn(async () => ({
      farmerId: 3,
      fullName: 'Ramesh',
      phone: '9000000001',
      villageId: 1,
      villageName: 'Barotha',
      villageNameHi: null,
      totalBilled: '1000.00',
      totalPaid: '250.00',
      balanceDue: '750.00',
      oldestDueOn: '2026-12-26',
    })),
  };
  const notify = async () => undefined;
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
    invoices: createInvoiceService(invoiceRepository, notify),
    payments: createPaymentService(paymentRepository, notify),
    khata: createKhataService(khataRepository),
  });
  return { app, invoiceRepository, paymentRepository, khataRepository };
}

function cookie(id: number) {
  return `${AUTH_COOKIE}=${signSession(id, secret)}`;
}

describe('billing, payments and khata routes', () => {
  it('restricts money routes to signed-in owner and staff users', async () => {
    const { app } = build();
    expect((await request(app).get('/api/khata')).status).toBe(401);
    expect((await request(app).get('/api/khata').set('Cookie', cookie(3))).status).toBe(403);
  });

  it('validates invoice and payment bodies before invoking services', async () => {
    const { app, invoiceRepository, paymentRepository } = build();
    const invoiceResponse = await request(app)
      .post('/api/invoices')
      .set('Cookie', cookie(1))
      .send({ farmerId: 3, jobCardIds: [9, 9], dueOn: '2026-12-26' });
    expect(invoiceResponse.status).toBe(400);
    expect(invoiceRepository.create).not.toHaveBeenCalled();

    const paymentResponse = await request(app)
      .post('/api/payments')
      .set('Cookie', cookie(2))
      .send({ farmerId: 3, amount: '250.00', method: 'upi' });
    expect(paymentResponse.status).toBe(400);
    expect(paymentResponse.body.fields.reference).toBeDefined();
    expect(paymentRepository.create).not.toHaveBeenCalled();
  });

  it('renders escaped Hindi invoice HTML and reads current khata balances', async () => {
    const { app, khataRepository } = build();
    const printed = await request(app).get('/api/invoices/7/print').set('Cookie', cookie(2));
    expect(printed.status).toBe(200);
    expect(printed.headers['content-type']).toContain('text/html');
    expect(printed.text).toContain('<html lang="hi">');
    expect(printed.headers['cache-control']).toBe('no-store');
    expect(printed.text).toContain('किराया बिल');
    expect(printed.text).toContain('1.00 घंटा');
    expect(printed.text).toContain('₹1,000.00');
    expect(printed.text).toContain('&lt;Ramesh&gt;');
    expect(printed.text).not.toContain('<Ramesh>');

    const balance = await request(app).get('/api/khata/3').set('Cookie', cookie(1));
    expect(balance.status).toBe(200);
    expect(balance.body.balanceDue).toBe('750.00');
    expect(khataRepository.get).toHaveBeenCalledWith(3);
  });
});
