// Proves failed sign-ins are limited, and that the limit lifts after the window.

import { describe, expect, it } from 'vitest';
import { createRateLimiter } from './rate-limit.ts';

describe('rate limiter', () => {
  it('blocks after the allowed number of failures and lifts after the window', () => {
    let time = 0;
    const limiter = createRateLimiter(3, 60_000, () => time);
    expect(limiter.check('a')).toBe(0);
    limiter.fail('a'); limiter.fail('a');
    expect(limiter.check('a')).toBe(0);
    limiter.fail('a');
    expect(limiter.check('a')).toBe(60);
    time = 61_000;
    expect(limiter.check('a')).toBe(0);
  });

  it('keeps keys apart and clears on success', () => {
    const limiter = createRateLimiter(1, 60_000, () => 0);
    limiter.fail('a');
    expect(limiter.check('a')).toBeGreaterThan(0);
    expect(limiter.check('b')).toBe(0);
    limiter.reset('a');
    expect(limiter.check('a')).toBe(0);
  });
});
