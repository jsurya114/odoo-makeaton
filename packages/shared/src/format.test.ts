// Tests for bigha → acre conversion, using the demo script's values.

import { describe, expect, it } from 'vitest';
import { toAcres } from './format.ts';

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
    expect(() => toAcres('0.01', 'bigha', INDORE_ACRES_PER_BIGHA)).toThrow(
      'smaller than 0.01 acre',
    );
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
