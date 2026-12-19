// Proves a search box cannot turn into a wildcard that matches every row.

import { describe, expect, it } from 'vitest';
import { containsPattern, escapeLike } from './search.ts';

describe('search patterns', () => {
  it('escapes the LIKE wildcards and the escape character', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });

  it('finds the text anywhere', () => {
    expect(containsPattern('CH-01')).toBe('%CH-01%');
  });
});
