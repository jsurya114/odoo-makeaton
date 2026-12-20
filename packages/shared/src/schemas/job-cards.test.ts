// Tests for the operator's input rules, shared by the phone form and the API.

import { describe, expect, it } from 'vitest';
import {
  fieldCashSchema,
  fuelFillSchema,
  jobCardFinishSchema,
  jobCardStartSchema,
  jobListQuerySchema,
} from './job-cards.ts';

const finish = { hourMeterEnd: '1204.5', areaCoveredAcres: '3' };

describe('jobCardStartSchema', () => {
  it('reads the meter as text, exactly as the dial shows it', () => {
    expect(jobCardStartSchema.parse({ bookingId: '12', hourMeterStart: 1200 })).toEqual({
      bookingId: 12,
      hourMeterStart: '1200',
    });
  });

  it.each(['12x', '1200.55', '-5', '', '1,200'])('refuses the reading %j', (hourMeterStart) => {
    expect(jobCardStartSchema.safeParse({ bookingId: 1, hourMeterStart }).success).toBe(false);
  });
});

describe('jobCardStartSchema clientUuid', () => {
  const start = { bookingId: 1, hourMeterStart: '1200.0' };

  it('accepts an offline id and leaves it out when none is given', () => {
    const clientUuid = '6f1c1d0e-8f5e-4b7a-9d6e-2a4c3b1f0a9d';
    expect(jobCardStartSchema.parse({ ...start, clientUuid })).toMatchObject({ clientUuid });
    expect(jobCardStartSchema.parse(start)).not.toHaveProperty('clientUuid');
  });

  it('refuses an id that is not a uuid', () => {
    expect(jobCardStartSchema.safeParse({ ...start, clientUuid: 'abc' }).success).toBe(false);
  });
});

describe('jobCardFinishSchema', () => {
  it('takes no stuck time unless it is given', () => {
    expect(jobCardFinishSchema.parse(finish)).toMatchObject({
      hourMeterEnd: '1204.5',
      areaCoveredAcres: '3',
      downtimeMinutes: 0,
    });
  });

  it('asks why the machine was stuck, beside that field', () => {
    const result = jobCardFinishSchema.safeParse({ ...finish, downtimeMinutes: '60' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['downtimeReason'],
      message: 'Say why the machine was stuck',
    });
  });

  it('accepts stuck time with a reason', () => {
    expect(
      jobCardFinishSchema.parse({ ...finish, downtimeMinutes: '60', downtimeReason: 'Stuck in mud' })
        .downtimeMinutes,
    ).toBe(60);
  });

  it.each([
    ['negative stuck time', { downtimeMinutes: -5 }],
    ['more than a day stuck', { downtimeMinutes: 1441, downtimeReason: 'x' }],
    ['half a minute', { downtimeMinutes: 1.5, downtimeReason: 'x' }],
    ['no area', { areaCoveredAcres: '0' }],
    ['more than 500 acres', { areaCoveredAcres: '501' }],
    ['an end time without a zone', { endedAt: '2026-12-19T10:00:00' }],
  ])('refuses %s', (_name, change) => {
    expect(jobCardFinishSchema.safeParse({ ...finish, ...change }).success).toBe(false);
  });
});

describe('fieldCashSchema', () => {
  it('keeps the amount as text so no paise are lost', () => {
    expect(fieldCashSchema.parse({ jobCardId: '3', amount: 3500.5 })).toEqual({
      jobCardId: 3,
      amount: '3500.5',
    });
  });

  it.each(['0', '-1', '12.345', 'abc', '100000000'])('refuses the amount %j', (amount) => {
    expect(fieldCashSchema.safeParse({ jobCardId: 1, amount }).success).toBe(false);
  });
});

describe('fuelFillSchema', () => {
  const fill = { machineId: 1, litres: '22.5', amount: '2115.50', engineHoursAtFill: '1204.5' };

  it('accepts a fill', () => {
    expect(fuelFillSchema.parse(fill)).toEqual(fill);
  });

  it.each([
    ['600', 'more than a tank'],
    ['0', 'no diesel'],
    ['22.55', 'two decimals of a litre'],
  ])('refuses %s litres (%s)', (litres) => {
    expect(fuelFillSchema.safeParse({ ...fill, litres }).success).toBe(false);
  });
});

describe('jobListQuerySchema', () => {
  it('asks for the first page of today when nothing is given', () => {
    expect(jobListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('refuses a date that is not a date', () => {
    expect(jobListQuerySchema.safeParse({ date: 'tomorrow' }).success).toBe(false);
  });
});
