// A small in-memory limiter for failed sign-ins: after too many failures for one key in a window, refuse
// further tries until the window ends. One process serves the whole business, so memory is enough.

export interface RateLimiter {
  /** Seconds the caller must wait, or 0 when allowed. */
  check(key: string): number;
  fail(key: string): void;
  reset(key: string): void;
}

export function createRateLimiter(maxFailures: number, windowMs: number, now: () => number = Date.now): RateLimiter {
  const failures = new Map<string, { count: number; first: number }>();

  function current(key: string) {
    const entry = failures.get(key);
    if (entry && now() - entry.first >= windowMs) {
      failures.delete(key);
      return undefined;
    }
    return entry;
  }

  return {
    check(key) {
      const entry = current(key);
      if (!entry || entry.count < maxFailures) return 0;
      return Math.ceil((entry.first + windowMs - now()) / 1000);
    },
    fail(key) {
      const entry = current(key);
      if (entry) entry.count += 1;
      else failures.set(key, { count: 1, first: now() });
    },
    reset(key) {
      failures.delete(key);
    },
  };
}
