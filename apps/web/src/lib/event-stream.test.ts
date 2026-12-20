// Proves the live stream opens again after an ended access token, backs off when that keeps failing, stops when
// the person is signed out, and tells the screen when it came back after a loss.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RefreshOutcome } from './api-client';
import { openEventStream } from './event-stream';

class FakeSource {
  static all: FakeSource[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  listeners = new Map<string, () => void>();
  closed = false;
  constructor() {
    FakeSource.all.push(this);
  }
  addEventListener(name: string, handler: () => void) {
    this.listeners.set(name, handler);
  }
  close() {
    this.closed = true;
  }
  /** The browser gave up for good, as it does on a 401. */
  die() {
    this.readyState = 2;
    this.onerror?.();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSource.all = [];
});
afterEach(() => vi.useRealTimers());

const open = (
  refresh: () => Promise<RefreshOutcome>,
  hooks = {},
  handlers: Record<string, () => void> = {},
) => openEventStream(handlers, hooks, { create: () => new FakeSource(), refresh });

describe('openEventStream', () => {
  it('refreshes the session and opens again when the stream closes for good, and reports the reconnect', async () => {
    const refresh = vi.fn(async (): Promise<RefreshOutcome> => 'ok');
    const onConnected = vi.fn();
    const onChange = vi.fn();
    open(refresh, { onConnected }, { 'schedule.changed': onChange });
    FakeSource.all[0]!.onopen?.();
    expect(onConnected).toHaveBeenLastCalledWith(false);

    FakeSource.all[0]!.die();
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(FakeSource.all).toHaveLength(2);
    FakeSource.all[1]!.onopen?.();
    expect(onConnected).toHaveBeenLastCalledWith(true);
    FakeSource.all[1]!.listeners.get('schedule.changed')?.();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('leaves a dropped connection to the browser while it is still trying', async () => {
    const refresh = vi.fn(async (): Promise<RefreshOutcome> => 'ok');
    const onDisconnected = vi.fn();
    open(refresh, { onDisconnected });
    FakeSource.all[0]!.readyState = 0;
    FakeSource.all[0]!.onerror?.();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onDisconnected).toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(FakeSource.all).toHaveLength(1);
  });

  it('waits longer after each stream that closes again at once, and starts over once one stays open', async () => {
    const refresh = vi.fn(async (): Promise<RefreshOutcome> => 'ok');
    open(refresh);
    FakeSource.all[0]!.die();
    await vi.advanceTimersByTimeAsync(0); // first retry: at once
    FakeSource.all[1]!.die();
    await vi.advanceTimersByTimeAsync(999);
    expect(FakeSource.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1); // second: after 1 s
    expect(FakeSource.all).toHaveLength(3);
    FakeSource.all[2]!.die();
    await vi.advanceTimersByTimeAsync(1999);
    expect(FakeSource.all).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1); // third: after 2 s
    expect(FakeSource.all).toHaveLength(4);
    FakeSource.all[3]!.onopen?.(); // it stayed open: the wait starts over
    FakeSource.all[3]!.die();
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeSource.all).toHaveLength(5);
  });

  it('does not open again when the person is signed out, or after it was closed', async () => {
    const refresh = vi.fn(async (): Promise<RefreshOutcome> => 'denied');
    const stop = open(refresh);
    FakeSource.all[0]!.die();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSource.all).toHaveLength(1);

    const stopAgain = open(async () => 'ok');
    FakeSource.all[1]!.die();
    stopAgain();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSource.all).toHaveLength(2);
    expect(FakeSource.all[1]!.closed).toBe(true);
    stop();
  });

  it('tries again with a wait when the refresh fails on the network, and reconnects once it works', async () => {
    const answers: RefreshOutcome[] = ['network', 'network', 'ok'];
    const refresh = vi.fn(async (): Promise<RefreshOutcome> => answers.shift() ?? 'ok');
    open(refresh);
    FakeSource.all[0]!.die();
    await vi.advanceTimersByTimeAsync(0); // refresh fails: nothing opened yet
    expect(FakeSource.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000); // second try fails too
    expect(FakeSource.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000); // third works
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(FakeSource.all).toHaveLength(2);
  });

  it('waits out an account change instead of giving up', async () => {
    const answers: RefreshOutcome[] = ['busy', 'ok'];
    open(async () => answers.shift() ?? 'ok');
    FakeSource.all[0]!.die();
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeSource.all).toHaveLength(2);
  });
});
