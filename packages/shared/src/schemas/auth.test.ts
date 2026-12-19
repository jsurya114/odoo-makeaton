// Contract tests for login credentials accepted by both the web form and API.
import { describe, expect, it } from 'vitest';
import { authLoginSchema } from './auth.ts';

describe('authLoginSchema', () => {
  it('accepts staff phone and password credentials', () => {
    expect(authLoginSchema.parse({ phone: '9000000001', password: 'secret' })).toEqual({
      phone: '9000000001',
      password: 'secret',
    });
  });

  it('accepts operator phone and PIN credentials', () => {
    expect(authLoginSchema.parse({ phone: '9000000002', pin: '1234' })).toEqual({
      phone: '9000000002',
      pin: '1234',
    });
  });

  it('rejects missing secrets and role claims', () => {
    expect(authLoginSchema.safeParse({ phone: '9000000001' }).success).toBe(false);
    expect(authLoginSchema.safeParse({ phone: '9000000001', pin: '1234', role: 'owner' }).success).toBe(
      false,
    );
  });
});
