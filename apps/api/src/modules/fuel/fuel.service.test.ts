// Proves the fuel log: an operator logs diesel only for the machine of their own job, staff may log any fill.

import { describe, expect, it, vi } from 'vitest';
import type { FuelFillItem } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { FuelStore } from './fuel.queries.ts';
import { createFuelService } from './fuel.service.ts';

const saved: FuelFillItem = {
  id: 1,
  machineId: 5,
  machineCode: 'TR-01',
  jobCardId: 1,
  litres: '22.5',
  amount: '2115.50',
  engineHoursAtFill: '1204.5',
  filledAt: '2026-12-19T10:00:00.000Z',
};
const withoutJob = { machineId: 5, litres: '22.5', amount: '2115.50', engineHoursAtFill: '1204.5' };
const fill = { ...withoutJob, jobCardId: 1 };

function fakeStore(): FuelStore {
  return {
    insert: vi.fn(async () => 1),
    find: async () => saved,
    list: async () => [saved],
    count: async () => 1,
  };
}
const jobCards = { get: vi.fn(async () => ({ machineId: 5 }) as never) };
const operator = { id: 3, role: 'operator' as const };
const staff = { id: 2, role: 'staff' as const };

describe('record', () => {
  it('logs an operator’s fill against their own job, filled by them', async () => {
    const store = fakeStore();
    expect(await createFuelService(store, jobCards, async () => {}).record(operator, fill)).toEqual(saved);
    expect(store.insert).toHaveBeenCalledWith(fill, 3);
  });

  it('asks an operator which job the diesel was for', async () => {
    const store = fakeStore();
    await expect(
      createFuelService(store, jobCards, async () => {}).record(operator, withoutJob),
    ).rejects.toMatchObject({ status: 400, code: 'JOB_NEEDED' });
    expect(store.insert).not.toHaveBeenCalled();
  });

  it('refuses a machine that is not the job’s machine', async () => {
    await expect(
      createFuelService(fakeStore(), jobCards, async () => {}).record(operator, { ...fill, machineId: 6 }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'WRONG_MACHINE',
      fields: { machineId: expect.any(String) },
    });
  });

  it('answers 404 for another operator’s job', async () => {
    const notMine = {
      get: async () => {
        throw new HttpError(404, 'Job card not found');
      },
    };
    await expect(
      createFuelService(fakeStore(), notMine, async () => {}).record(operator, fill),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('lets staff log any fill, with or without a job', async () => {
    const store = fakeStore();
    await createFuelService(store, { get: vi.fn() }, async () => {}).record(staff, withoutJob);
    expect(store.insert).toHaveBeenCalledWith(withoutJob, 2);
  });
});

describe('record: a job and its machine must agree for everyone', () => {
  it('refuses staff pairing a job with the wrong machine', async () => {
    const store = fakeStore();
    await expect(
      createFuelService(store, jobCards, async () => {}).record(staff, { ...fill, machineId: 6 }),
    ).rejects.toMatchObject({ status: 400, code: 'WRONG_MACHINE' });
    expect(store.insert).not.toHaveBeenCalled();
  });

  it('lets staff pair a job with its own machine', async () => {
    const store = fakeStore();
    await createFuelService(store, jobCards, async () => {}).record(staff, fill);
    expect(store.insert).toHaveBeenCalledWith(fill, 2);
  });

  it('answers 404 when staff name a job card that does not exist', async () => {
    const missing = {
      get: async () => {
        throw new HttpError(404, 'Job card not found');
      },
    };
    await expect(
      createFuelService(fakeStore(), missing, async () => {}).record(staff, fill),
    ).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('list', () => {
  it('describes the page with its total', async () => {
    expect(
      await createFuelService(fakeStore(), jobCards, async () => {}).list({ page: 1, pageSize: 20 }),
    ).toMatchObject({ total: 1, pages: 1 });
  });
});
