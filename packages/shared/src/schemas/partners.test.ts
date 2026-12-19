// Proves the partner forms accept what a partner can really type and refuse what the database would refuse.

import { describe, expect, it } from 'vitest';
import { todayInIst } from '../board.ts';
import {
  equipmentApproveSchema,
  equipmentCreateSchema,
  partnerSignupSchema,
  payoutCreateSchema,
} from './partners.ts';

const tractor = {
  machineTypeId: '1',
  makeModel: ' Mahindra 575 DI ',
  quantity: '2',
  purchaseYear: '2021',
  registrationNo: 'mp09 ab 4521',
  condition: 'good',
  engineHours: '2150',
  lastServiceOn: '2026-11-28',
  lastServiceEngineHours: '2010',
  notes: '',
};

describe('partnerSignupSchema', () => {
  it('accepts a partner with an optional village and UPI id left blank', () => {
    expect(
      partnerSignupSchema.parse({
        fullName: 'Mahesh',
        phone: '9000000099',
        password: 'long-enough',
        villageId: '',
        upiId: '',
      }),
    ).toEqual({ fullName: 'Mahesh', phone: '9000000099', password: 'long-enough' });
  });

  it('refuses a short password and a malformed UPI id', () => {
    const result = partnerSignupSchema.safeParse({
      fullName: 'M',
      phone: '9000000099',
      password: '1234',
      upiId: 'abc',
    });
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(['password', 'upiId']);
  });
});

describe('equipmentCreateSchema', () => {
  it('reads numbers from a form, upper-cases the registration and drops empty notes', () => {
    expect(equipmentCreateSchema.parse(tractor)).toEqual({
      ...tractor,
      machineTypeId: 1,
      makeModel: 'Mahindra 575 DI',
      quantity: 2,
      purchaseYear: 2021,
      registrationNo: 'MP09 AB 4521',
      notes: undefined,
    });
  });

  it('refuses 0 or more than 20 units', () => {
    expect(equipmentCreateSchema.safeParse({ ...tractor, quantity: '0' }).success).toBe(false);
    expect(equipmentCreateSchema.safeParse({ ...tractor, quantity: '21' }).success).toBe(false);
  });

  it('refuses a last service past the meter, or with no meter at all', () => {
    expect(equipmentCreateSchema.safeParse({ ...tractor, lastServiceEngineHours: '2200' }).success).toBe(
      false,
    );
    expect(equipmentCreateSchema.safeParse({ ...tractor, engineHours: '' }).success).toBe(false);
  });

  it('refuses a service date or purchase year in the future', () => {
    const nextYear = String(Number(todayInIst().slice(0, 4)) + 1);
    expect(equipmentCreateSchema.safeParse({ ...tractor, lastServiceOn: `${nextYear}-01-01` }).success).toBe(
      false,
    );
    expect(equipmentCreateSchema.safeParse({ ...tractor, purchaseYear: nextYear }).success).toBe(false);
  });
});

describe('equipmentApproveSchema', () => {
  it('takes a whole percentage from 1 to 100', () => {
    expect(equipmentApproveSchema.parse({ sharePercent: '70' })).toEqual({ sharePercent: 70 });
    expect(equipmentApproveSchema.safeParse({ sharePercent: 0 }).success).toBe(false);
    expect(equipmentApproveSchema.safeParse({ sharePercent: 101 }).success).toBe(false);
  });
});

describe('payoutCreateSchema', () => {
  it('needs a reference for UPI or bank, not for cash', () => {
    const payout = { amount: '1500', paidOn: '2026-12-01' };
    expect(payoutCreateSchema.safeParse({ ...payout, method: 'cash' }).success).toBe(true);
    expect(payoutCreateSchema.safeParse({ ...payout, method: 'upi', reference: ' ' }).success).toBe(false);
    expect(
      payoutCreateSchema.safeParse({ ...payout, method: 'bank_transfer', reference: 'UTR123' }).success,
    ).toBe(true);
  });
});
