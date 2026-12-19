// Tests for the id rules shared by every module.

import { describe, expect, it } from 'vitest';
import { idParamSchema } from './common.ts';

describe('idParamSchema', () => {
  it('turns the id in a URL into a number', () => {
    expect(idParamSchema.parse({ id: '42' })).toEqual({ id: 42 });
  });

  it.each(['abc', '0', '-1', '1.5', '1e2', ''])('refuses %j', (id) => {
    expect(idParamSchema.safeParse({ id }).success).toBe(false);
  });
});
