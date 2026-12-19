// Billing service tests prove invoice creation announces the committed invoice.

import { describe, expect, it, vi } from 'vitest';
import type { InvoiceRecord } from './invoices.queries.ts';
import { createInvoiceService } from './invoices.service.ts';

const invoice: InvoiceRecord = {
  id: 8,
  invoiceNo: 'DAR/2026-27/000008',
  farmerId: 4,
  farmerName: 'Ramesh',
  farmerPhone: '9000000001',
  farmerLanguage: 'hi',
  issuedOn: '2026-12-19',
  dueOn: '2026-12-26',
  taxNote: 'Hire of agricultural machinery: no GST charged',
  isVoid: false,
  total: '3500.00',
  lines: [],
};

describe('invoice service', () => {
  it('creates an itemized invoice and publishes its ids', async () => {
    const repository = { create: vi.fn(async () => invoice), get: vi.fn(), list: vi.fn() };
    const notify = vi.fn(async () => undefined);
    const service = createInvoiceService(repository, notify);

    await expect(service.create({ farmerId: 4, jobCardIds: [2], dueOn: '2026-12-26' }, 1)).resolves.toEqual(
      invoice,
    );
    expect(repository.create).toHaveBeenCalledWith({ farmerId: 4, jobCardIds: [2], dueOn: '2026-12-26' }, 1);
    expect(notify).toHaveBeenCalledWith({ name: 'invoice.created', data: { invoiceId: 8, farmerId: 4 } });
  });

  it('returns the saved invoice when the announcement fails, so nobody saves it twice', async () => {
    const repository = { create: vi.fn(async () => invoice), get: vi.fn(), list: vi.fn() };
    const service = createInvoiceService(repository, async () => {
      throw new Error('connection lost');
    });

    await expect(service.create({ farmerId: 4, jobCardIds: [2], dueOn: '2026-12-26' }, 1)).resolves.toEqual(
      invoice,
    );
    expect(repository.create).toHaveBeenCalledTimes(1);
  });

  it('returns not found for an unknown invoice', async () => {
    const service = createInvoiceService(
      { create: vi.fn(), get: vi.fn(async () => undefined), list: vi.fn() },
      vi.fn(),
    );
    await expect(service.get(999)).rejects.toMatchObject({ status: 404 });
  });
});
