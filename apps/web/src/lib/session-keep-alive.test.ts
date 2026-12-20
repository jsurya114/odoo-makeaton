// Proves the session is renewed before the access token ends, only while the page is showing, and again when a
// tab comes back after a pause.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEEP_ALIVE_MS, startSessionKeepAlive } from './session-keep-alive';

function fakePage(state = 'visible') {
  const handlers = new Set<() => void>();
  return {
    visibilityState: state,
    addEventListener: (_: 'visibilitychange', handler: () => void) => handlers.add(handler),
    removeEventListener: (_: 'visibilitychange', handler: () => void) => handlers.delete(handler),
    show() {
      this.visibilityState = 'visible';
      handlers.forEach((handler) => handler());
    },
    handlers,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('startSessionKeepAlive', () => {
  it('renews every 10 minutes while the page is showing, which is before the 15 minute token ends', async () => {
    const refresh = vi.fn(async () => true);
    startSessionKeepAlive(refresh, fakePage());
    await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 3);
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(KEEP_ALIVE_MS).toBeLessThan(15 * 60 * 1000);
  });

  it('does not renew a hidden page, but does when it comes back after a pause', async () => {
    const refresh = vi.fn(async () => true);
    const page = fakePage('hidden');
    startSessionKeepAlive(refresh, page);
    await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
    page.show();
    expect(refresh).toHaveBeenCalledTimes(1);
    page.show(); // switching back at once does not ask again
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('stops when told to', async () => {
    const refresh = vi.fn(async () => true);
    const page = fakePage();
    const stop = startSessionKeepAlive(refresh, page);
    stop();
    await vi.advanceTimersByTimeAsync(KEEP_ALIVE_MS * 2);
    expect(refresh).not.toHaveBeenCalled();
    expect(page.handlers.size).toBe(0);
  });
});
