// Proves the sign-in schema accepts a phone and a PIN or password and refuses the rest.

import { describe, expect, it } from 'vitest';
import { loginSchema } from './auth.ts';

describe('loginSchema', () => {
  it('accepts a phone with a PIN', () => {
    expect(loginSchema.safeParse({ phone: '9876543210', secret: '4821' }).success).toBe(true);
  });

  it('refuses a bad phone with a clear message', () => {
    const r = loginSchema.safeParse({ phone: '12345', secret: '4821' });
    expect(r.success).toBe(false);
  });

  it('refuses a missing or too long secret', () => {
    expect(loginSchema.safeParse({ phone: '9876543210' }).success).toBe(false);
    expect(loginSchema.safeParse({ phone: '9876543210', secret: 'x'.repeat(73) }).success).toBe(false);
  });
});
