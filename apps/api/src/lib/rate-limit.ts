// A small in-memory limiter for sign-in tries. A try is counted the moment it starts, before any slow work,
// so many requests sent at once cannot all slip under the limit. A successful sign-in gives its try back.

export interface RateLimiter {
  /** Counts a try. Returns the seconds the caller must wait when the limit is already reached, or 0 when allowed. */
  attempt(key: string): number;
  /** Gives back one counted try (after a success on a shared key). */
  release(key: string): void;
  /** Forgets all tries for the key. */
  reset(key: string): void;
}

export function createRateLimiter(
  maxTries: number,
  windowMs: number,
  now: () => number = Date.now,
): RateLimiter {
  const tries = new Map<string, { count: number; first: number }>();

  function current(key: string) {
    const entry = tries.get(key);
    if (entry && now() - entry.first >= windowMs) {
      tries.delete(key);
      return undefined;
    }
    return entry;
  }

  return {
    attempt(key) {
      const entry = current(key);
      if (entry && entry.count >= maxTries) return Math.ceil((entry.first + windowMs - now()) / 1000);
      if (entry) entry.count += 1;
      else tries.set(key, { count: 1, first: now() });
      return 0;
    },
    release(key) {
      const entry = current(key);
      if (!entry) return;
      entry.count -= 1;
      if (entry.count <= 0) tries.delete(key);
    },
    reset(key) {
      tries.delete(key);
    },
  };
}
