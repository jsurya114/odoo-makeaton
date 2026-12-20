// Tests for the farmer and field input rules shared by the API and the forms.

import { describe, expect, it } from 'vitest';
import {
  farmerCreateSchema,
  farmerListQuerySchema,
  fieldCreateSchema,
  villageCreateSchema,
  villageLookupQuerySchema,
} from './farmers.ts';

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

  it('accepts a village id as digit-only text with spaces around it', () => {
    expect(farmerCreateSchema.parse({ ...ramesh, villageId: ' 4 ' }).villageId).toBe(4);
  });

  // Regression: coercion used to turn true into 1 and [4] into 4, which could attach
  // a farmer to the wrong village or negotiated-rate group.
  it.each([
    ['a boolean', true],
    ['an array', [4]],
    ['an object', { id: 4 }],
    ['scientific notation', '1e2'],
    ['text with letters', '4abc'],
    ['an empty string', ''],
    ['zero', 0],
    ['a negative number', '-1'],
    ['a decimal', 4.5],
  ])('refuses a village id that is %s', (_case, villageId) => {
    const result = farmerCreateSchema.safeParse({ ...ramesh, villageId });
    expect(result.error?.issues[0]).toMatchObject({
      message: 'Choose a value from the list',
      path: ['villageId'],
    });
  });

  it('accepts a farmer group id as a number or digit-only text, and allows none', () => {
    expect(farmerCreateSchema.parse({ ...ramesh, farmerGroupId: 7 }).farmerGroupId).toBe(7);
    expect(farmerCreateSchema.parse({ ...ramesh, farmerGroupId: '7' }).farmerGroupId).toBe(7);
    expect(farmerCreateSchema.parse({ ...ramesh, farmerGroupId: null }).farmerGroupId).toBeNull();
    expect(farmerCreateSchema.parse(ramesh).farmerGroupId).toBeUndefined();
  });

  it.each([
    ['a boolean', true],
    ['an array', [4]],
    ['an object', { id: 4 }],
  ])('refuses a farmer group id that is %s', (_case, farmerGroupId) => {
    const result = farmerCreateSchema.safeParse({ ...ramesh, farmerGroupId });
    expect(result.error?.issues[0]).toMatchObject({
      message: 'Choose a value from the list',
      path: ['farmerGroupId'],
    });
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

  it.each([
    ['a boolean', true],
    ['an array', [4]],
    ['an object', { id: 4 }],
  ])('refuses a field village id that is %s', (_case, villageId) => {
    const result = fieldCreateSchema.safeParse({ ...nearTheCanal, villageId });
    expect(result.error?.issues[0]).toMatchObject({
      message: 'Choose a value from the list',
      path: ['villageId'],
    });
  });

  // Regression: coercion used to turn [12] into the area "12".
  it.each([
    ['an array', [12]],
    ['a boolean', true],
    ['an object', { value: 12 }],
    ['null', null],
  ])('refuses an area that is %s', (_case, enteredArea) => {
    const result = fieldCreateSchema.safeParse({ ...nearTheCanal, enteredArea });
    expect(result.error?.issues[0]).toMatchObject({
      message: 'Enter the field size',
      path: ['enteredArea'],
    });
  });

  it('refuses a number that has no clean decimal form', () => {
    expect(fieldCreateSchema.safeParse({ ...nearTheCanal, enteredArea: 1e21 }).success).toBe(false);
    expect(fieldCreateSchema.safeParse({ ...nearTheCanal, enteredArea: Number.NaN }).success).toBe(false);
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

describe('farmerListQuerySchema', () => {
  it('defaults to the first page of 20, sorted by name', () => {
    expect(farmerListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, sort: 'name' });
  });

  it('reads the filters a browser sends as text', () => {
    const query = farmerListQuerySchema.parse({ q: ' ramesh ', villageId: '4', page: '2', sort: 'newest' });
    expect(query).toMatchObject({ q: 'ramesh', villageId: 4, page: 2, sort: 'newest' });
  });

  it.each([
    ['a page size over the cap', { pageSize: '101' }],
    ['a one-letter search', { q: 'a' }],
    ['a sort column that is not on the list', { sort: 'phone' }],
    ['a village that is not a number', { villageId: 'x' }],
  ])('refuses %s', (_name, query) => {
    expect(farmerListQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('villageLookupQuerySchema', () => {
  it('trims the search text', () => {
    expect(villageLookupQuerySchema.parse({ q: '  hatod ' })).toEqual({ q: 'hatod' });
  });

  it.each([
    ['missing', {}],
    ['one letter', { q: ' h ' }],
    ['longer than 60 characters', { q: 'a'.repeat(61) }],
  ])('refuses a search that is %s', (_case, query) => {
    expect(villageLookupQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('villageCreateSchema', () => {
  const hatod = { name: ' Hatod ', districtId: 1, latitude: 22.796, longitude: 75.737 };

  it('accepts a place in India and trims its name', () => {
    expect(villageCreateSchema.parse(hatod)).toEqual({ ...hatod, name: 'Hatod' });
  });

  it.each([
    ['an empty name', { ...hatod, name: '  ' }, 'name'],
    ['no district', { ...hatod, districtId: undefined }, 'districtId'],
    ['a latitude outside India', { ...hatod, latitude: 51.5 }, 'latitude'],
    ['a longitude outside India', { ...hatod, longitude: -0.12 }, 'longitude'],
    ['coordinates sent as text', { ...hatod, latitude: '22.7' }, 'latitude'],
  ])('refuses %s', (_case, input, path) => {
    const result = villageCreateSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([path]);
  });
});
