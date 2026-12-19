// Tests for the farmer and field input rules shared by the API and the forms.

import { describe, expect, it } from 'vitest';
import { farmerCreateSchema, fieldCreateSchema } from './farmers.ts';

const ramesh = { fullName: '  Ramesh Patel ', phone: '9000000001', villageId: 4 };

function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe('farmerCreateSchema', () => {
  it('accepts Ramesh, trims his name and defaults to Hindi', () => {
    const result = farmerCreateSchema.parse(ramesh);
    expect(result).toEqual({
      fullName: 'Ramesh Patel',
      phone: '9000000001',
      villageId: 4,
      preferredLanguage: 'hi',
    });
  });

  it('coerces a village id sent from a form as text', () => {
    expect(farmerCreateSchema.parse({ ...ramesh, villageId: '4' }).villageId).toBe(4);
  });

  it.each([
    ['too short', '900000001'],
    ['starts with 5', '5000000001'],
    ['has a country code', '+919000000001'],
    ['has letters', '90000000ab'],
  ])('refuses a phone that %s', (_case, phone) => {
    const result = farmerCreateSchema.safeParse({ ...ramesh, phone });
    expect(firstMessage(result)).toBe('Enter a 10-digit mobile number starting with 6 to 9');
  });

  it('refuses a blank name', () => {
    const result = farmerCreateSchema.safeParse({ ...ramesh, fullName: '   ' });
    expect(firstMessage(result)).toBe('Enter the farmer’s name');
  });

  it('refuses an unknown language', () => {
    expect(farmerCreateSchema.safeParse({ ...ramesh, preferredLanguage: 'ml' }).success).toBe(false);
  });
});

describe('fieldCreateSchema', () => {
  const nearTheCanal = { villageId: 4, label: 'Near the canal', enteredArea: '12', enteredUnit: 'bigha' };

  it('accepts "12 bigha" and keeps the area as a decimal string', () => {
    expect(fieldCreateSchema.parse(nearTheCanal)).toEqual(nearTheCanal);
  });

  it('accepts an area sent as a number', () => {
    expect(fieldCreateSchema.parse({ ...nearTheCanal, enteredArea: 3.5 }).enteredArea).toBe('3.5');
  });

  it.each([
    ['0', 'The size must be more than 0'],
    ['-3', 'Enter the size as a number with up to 2 decimals'],
    ['2.345', 'Enter the size as a number with up to 2 decimals'],
    ['twelve', 'Enter the size as a number with up to 2 decimals'],
  ])('refuses the area "%s"', (enteredArea, message) => {
    const result = fieldCreateSchema.safeParse({ ...nearTheCanal, enteredArea });
    expect(firstMessage(result)).toBe(message);
  });

  it('refuses a field above 500 acres and points at the area', () => {
    const result = fieldCreateSchema.safeParse({ ...nearTheCanal, enteredArea: '501', enteredUnit: 'acre' });
    expect(result.error?.issues[0]).toMatchObject({
      message: 'A field can be at most 500 acres',
      path: ['enteredArea'],
    });
  });

  it('refuses an unknown unit such as cent', () => {
    const result = fieldCreateSchema.safeParse({ ...nearTheCanal, enteredUnit: 'cent' });
    expect(firstMessage(result)).toBe('Choose acre or bigha');
  });

  it('refuses a missing field name', () => {
    const result = fieldCreateSchema.safeParse({ ...nearTheCanal, label: '' });
    expect(firstMessage(result)).toBe('Give the field a name, e.g. “Near the canal”');
  });
});
