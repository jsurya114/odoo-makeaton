// Proves the forms that set a password or PIN ask for it twice, and that the server schemas do not need the copy.

import { describe, expect, it } from 'vitest';
import { SECRET_MISMATCH } from './auth.ts';
import { farmerAccessFormSchema, farmerAccessSchema } from './farmer-portal.ts';
import { partnerSignupFormSchema, partnerSignupSchema } from './partners.ts';
import { signupApproveFormSchema, signupApproveSchema } from './signup-requests.ts';

const partner = { fullName: 'Mahesh', phone: '9000000099', password: 'long-enough' };

describe('forms that set a password or PIN', () => {
  it('accept the same secret typed twice', () => {
    expect(partnerSignupFormSchema.safeParse({ ...partner, confirm: 'long-enough' }).success).toBe(true);
    expect(farmerAccessFormSchema.safeParse({ pin: '123456', confirm: '123456' }).success).toBe(true);
    expect(
      signupApproveFormSchema.safeParse({
        password: 'owner-set-1',
        confirm: 'owner-set-1',
        hourlyWage: '150',
      }).success,
    ).toBe(true);
  });

  it('refuse two different entries, on the confirm field', () => {
    const result = partnerSignupFormSchema.safeParse({ ...partner, confirm: 'long-enough-x' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: ['confirm'], message: SECRET_MISMATCH });
    expect(farmerAccessFormSchema.safeParse({ pin: '123456', confirm: '654321' }).success).toBe(false);
  });

  it('refuse a missing confirmation', () => {
    expect(farmerAccessFormSchema.safeParse({ pin: '123456', confirm: '' }).success).toBe(false);
    expect(farmerAccessFormSchema.safeParse({ pin: '123456' }).success).toBe(false);
  });

  it('still apply the server rules to the secret itself', () => {
    expect(farmerAccessFormSchema.safeParse({ pin: '123', confirm: '123' }).success).toBe(false);
  });

  it('leave the API schemas without a confirm field', () => {
    expect(partnerSignupSchema.safeParse(partner).success).toBe(true);
    expect(farmerAccessSchema.safeParse({ pin: '123456' }).success).toBe(true);
    expect(signupApproveSchema.safeParse({ password: 'owner-set-1' }).success).toBe(true);
  });
});
