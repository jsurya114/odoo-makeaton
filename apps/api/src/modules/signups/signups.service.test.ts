// Proves the sign-up rules without a database: a request stores only a hash and gives no access, a taken phone is
// not revealed, an operator needs a wage to be approved, and a request is decided once.

import { describe, expect, it, vi } from 'vitest';
import type { SignupRequestItem } from '@dharti/shared';
import type { SignupsStore } from './signups.queries.ts';
import { createSignupsService } from './signups.service.ts';

const item = { id: 7, role: 'operator', status: 'approved' } as unknown as SignupRequestItem;

function build(overrides: Partial<SignupsStore> = {}) {
  const store = {
    create: vi.fn(async () => ({ outcome: 'created' }) as const),
    find: vi.fn(async () => item),
    approve: vi.fn(async () => ({ outcome: 'done' }) as const),
    reject: vi.fn(async () => ({ outcome: 'done' }) as const),
    ...overrides,
  } as unknown as SignupsStore;
  const notify = vi.fn(async () => undefined);
  const service = createSignupsService({ store, notify, hashSecret: async (secret) => `hashed:${secret}` });
  return { service, store, notify };
}

const input = {
  fullName: 'Ravi Kumar',
  phone: '9000000099',
  password: 'long-enough',
  role: 'operator' as const,
};

describe('request', () => {
  it('stores only the hash and tells the owner', async () => {
    const { service, store, notify } = build();
    await service.request(input);
    expect(store.create).toHaveBeenCalledWith({
      fullName: 'Ravi Kumar',
      phone: '9000000099',
      role: 'operator',
      passwordHash: 'hashed:long-enough',
    });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('answers the same and tells nobody when the phone already has an account or a waiting request', async () => {
    const { service, notify } = build({ create: vi.fn(async () => ({ outcome: 'ignored' }) as const) });
    await expect(service.request(input)).resolves.toBeUndefined();
    expect(notify).not.toHaveBeenCalled();
  });

  it('refuses with 503 when too many requests are waiting', async () => {
    const { service } = build({ create: vi.fn(async () => ({ outcome: 'full' }) as const) });
    await expect(service.request(input)).rejects.toMatchObject({ status: 503, code: 'SIGNUPS_FULL' });
  });
});

describe('approve', () => {
  it('passes the wage on, announces, and returns the request', async () => {
    const { service, store, notify } = build();
    await expect(service.approve(7, 1, { hourlyWage: '150.00' })).resolves.toBe(item);
    expect(store.approve).toHaveBeenCalledWith(7, 1, '150.00');
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('asks for the wage of an operator, on the wage field', async () => {
    const { service, notify } = build({ approve: vi.fn(async () => ({ outcome: 'needs_wage' }) as const) });
    await expect(service.approve(7, 1, {})).rejects.toMatchObject({
      status: 400,
      fields: { hourlyWage: expect.any(String) },
    });
    expect(notify).not.toHaveBeenCalled();
  });

  it('answers 409 for a request that was already decided', async () => {
    const { service } = build({ approve: vi.fn(async () => ({ outcome: 'reviewed' }) as const) });
    await expect(service.approve(7, 1, { hourlyWage: '150' })).rejects.toMatchObject({
      status: 409,
      code: 'ALREADY_REVIEWED',
    });
  });

  it('answers 404 for an unknown request', async () => {
    const { service } = build({ approve: vi.fn(async () => ({ outcome: 'not_found' }) as const) });
    await expect(service.approve(9, 1, {})).rejects.toMatchObject({ status: 404 });
  });
});

describe('reject', () => {
  it('records the reason and returns the request', async () => {
    const { service, store } = build();
    await expect(service.reject(7, 1, { reason: 'Not known to us' })).resolves.toBe(item);
    expect(store.reject).toHaveBeenCalledWith(7, 1, 'Not known to us');
  });

  it('answers 409 for a request that was already decided', async () => {
    const { service } = build({ reject: vi.fn(async () => ({ outcome: 'reviewed' }) as const) });
    await expect(service.reject(7, 1, { reason: 'No' })).rejects.toMatchObject({ status: 409 });
  });
});
