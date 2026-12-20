// Khata service tests cover the balance lookup and an unknown farmer.

import { describe, expect, it, vi } from 'vitest';
import type { KhataRecord } from './khata.queries.ts';
import { createKhataService } from './khata.service.ts';

const balance: KhataRecord = {
  farmerId: 4,
  fullName: 'Ramesh',
  phone: '9000000001',
  villageId: 1,
  villageName: 'Barotha',
  villageNameHi: 'बरोठा',
  totalBilled: '1000.00',
  totalPaid: '250.00',
  balanceDue: '750.00',
  oldestDueOn: '2026-12-26',
};

describe('khata service', () => {
  it('returns the balance the database calculated', async () => {
    const service = createKhataService({ list: vi.fn(), get: async () => balance });
    await expect(service.get(4)).resolves.toEqual(balance);
  });

  it('returns not found for an unknown farmer', async () => {
    const service = createKhataService({ list: vi.fn(), get: async () => undefined });
    await expect(service.get(999)).rejects.toMatchObject({ status: 404 });
  });
});
