// Tests for bigha → acre conversion, using the demo script's values.

import { describe, expect, it } from 'vitest';
import {
  formatAcres,
  formatDate,
  formatInstantDate,
  formatInstantDateTime,
  formatInstantTime,
  formatMoney,
  indiaLocalToInstant,
  instantToIndiaLocal,
  toAcres,
} from './format.ts';

const INDORE_ACRES_PER_BIGHA = '0.2500';

describe('toAcres', () => {
  it('converts the demo field: 12 bigha in Indore is 3.00 acres', () => {
    expect(toAcres('12', 'bigha', INDORE_ACRES_PER_BIGHA)).toBe('3.00');
  });

  it('keeps acres as acres with two decimals', () => {
    expect(toAcres('3', 'acre')).toBe('3.00');
    expect(toAcres(2.5, 'acre')).toBe('2.50');
  });

  it('rounds half up to two decimals', () => {
    expect(toAcres('7.5', 'bigha', '0.2470')).toBe('1.85'); // 1.8525
    expect(toAcres('1', 'bigha', '0.6250')).toBe('0.63'); // 0.625
    expect(toAcres('1', 'bigha', '0.6249')).toBe('0.62');
  });

  it('avoids float errors that plain multiplication would give', () => {
    // 0.1 × 3 in floats is 0.30000000000000004
    expect(toAcres('0.1', 'bigha', '3.0000')).toBe('0.30');
  });

  it('refuses a tiny field that rounds to 0.00 acres', () => {
    expect(() => toAcres('0.01', 'bigha', INDORE_ACRES_PER_BIGHA)).toThrow('smaller than 0.01 acre');
  });

  it('needs the district factor for bigha', () => {
    expect(() => toAcres('12', 'bigha')).toThrow('acresPerBigha is required');
  });

  it('refuses text, negatives and too many decimals', () => {
    expect(() => toAcres('abc', 'acre')).toThrow('not a positive decimal');
    expect(() => toAcres('-2', 'acre')).toThrow('not a positive decimal');
    expect(() => toAcres('1.234', 'acre')).toThrow('more than 2 decimal places');
  });
});

describe('formatMoney', () => {
  it.each([
    ['0.00', '₹0'],
    ['1000.00', '₹1,000'],
    ['120000.00', '₹1,20,000'],
    ['12345678.00', '₹1,23,45,678'],
    ['1204.50', '₹1,204.50'],
    ['99.5', '₹99.50'],
    ['-2000.00', '-₹2,000'],
    ['007.00', '₹7'],
  ])('shows %s as %s', (amount, shown) => {
    expect(formatMoney(amount)).toBe(shown);
  });

  it('keeps text it cannot read, so a bad value is visible rather than hidden', () => {
    expect(formatMoney('abc')).toBe('abc');
  });
});

describe('formatAcres', () => {
  it.each([
    ['3.00', '3'],
    ['2.50', '2.5'],
    ['0.25', '0.25'],
    ['10.00', '10'],
    ['12', '12'],
  ])('shows %s as %s', (acres, shown) => {
    expect(formatAcres(acres)).toBe(shown);
  });
});

describe('formatDate', () => {
  it('shows a calendar date as 20 Jun 2026 without shifting the day', () => {
    expect(formatDate('2026-06-20')).toBe('20 Jun 2026');
    expect(formatDate('2026-12-01')).toBe('1 Dec 2026');
  });

  it('keeps text it cannot read', () => {
    expect(formatDate('soon')).toBe('soon');
  });
});

describe('formatInstantDate', () => {
  it('shows the day in India, not the UTC day', () => {
    expect(formatInstantDate('2026-12-19T19:00:00.000Z')).toBe('20 Dec 2026');
    expect(formatInstantDate('2026-12-19T18:29:59.000Z')).toBe('19 Dec 2026');
    expect(formatInstantDate('2026-12-31T20:00:00+00:00')).toBe('1 Jan 2027');
  });

  it('keeps text it cannot read', () => {
    expect(formatInstantDate('soon')).toBe('soon');
  });
});

describe('instantToIndiaLocal and indiaLocalToInstant', () => {
  it('reads a moment as India time for a date-and-time input', () => {
    expect(instantToIndiaLocal('2026-12-19T10:42:00.000Z')).toBe('2026-12-19T16:12');
    expect(instantToIndiaLocal('2026-12-19T19:00:00.000Z')).toBe('2026-12-20T00:30');
    expect(instantToIndiaLocal('soon')).toBe('');
  });

  it('reads what was typed as India time', () => {
    expect(indiaLocalToInstant('2026-12-19T16:12')).toBe('2026-12-19T10:42:00.000Z');
    expect(indiaLocalToInstant('2026-12-20T00:30')).toBe('2026-12-19T19:00:00.000Z');
  });

  it('refuses a value that is not a date and time', () => {
    expect(indiaLocalToInstant('')).toBeUndefined();
    expect(indiaLocalToInstant('2026-13-40T99:99')).toBeUndefined();
    expect(indiaLocalToInstant('yesterday')).toBeUndefined();
  });
});

describe('formatInstantDateTime', () => {
  it('shows the day and the clock time in India', () => {
    expect(formatInstantDateTime('2026-12-19T10:42:00.000Z')).toBe('19 Dec 2026, 4:12 pm');
    expect(formatInstantDateTime('2026-12-19T19:00:00.000Z')).toBe('20 Dec 2026, 12:30 am');
  });

  it('keeps text it cannot read', () => {
    expect(formatInstantDateTime('soon')).toBe('soon');
  });
});

describe('formatInstantTime', () => {
  it('shows the clock time in India', () => {
    expect(formatInstantTime('2026-12-19T10:42:00.000Z')).toBe('4:12 pm');
    expect(formatInstantTime('2026-12-19T03:30:00.000Z')).toBe('9:00 am');
  });

  it('keeps text it cannot read', () => {
    expect(formatInstantTime('soon')).toBe('soon');
  });
});
