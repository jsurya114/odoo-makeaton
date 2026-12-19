// Proves sign-in tries are limited, counted at once, and that the limit lifts after the window.

import { describe, expect, it } from 'vitest';
import { createRateLimiter } from './rate-limit.ts';

describe('rate limiter', () => {
  it('blocks after the allowed number of tries and lifts after the window', () => {
    let time = 0;
    const limiter = createRateLimiter(3, 60_000, () => time);
    expect(limiter.attempt('a')).toBe(0);
    expect(limiter.attempt('a')).toBe(0);
    expect(limiter.attempt('a')).toBe(0);
    expect(limiter.attempt('a')).toBe(60);
    time = 61_000;
    expect(limiter.attempt('a')).toBe(0);
  });

  it('counts tries at once, so a burst cannot get past the limit', () => {
    const limiter = createRateLimiter(5, 60_000, () => 0);
    const answers = Array.from({ length: 50 }, () => limiter.attempt('a'));
    expect(answers.filter((wait) => wait === 0)).toHaveLength(5);
  });

  it('keeps keys apart, and release and reset give tries back', () => {
    const limiter = createRateLimiter(1, 60_000, () => 0);
    limiter.attempt('a');
    expect(limiter.attempt('a')).toBeGreaterThan(0);
    expect(limiter.attempt('b')).toBe(0);
    limiter.release('a');
    expect(limiter.attempt('a')).toBe(0);
    limiter.reset('a');
    expect(limiter.attempt('a')).toBe(0);
  });
});
