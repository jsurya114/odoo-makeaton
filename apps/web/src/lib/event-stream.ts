// One way to listen to /api/events for every screen. The browser reconnects an EventSource by itself after a dropped
// connection, but gives up for good on a 401, which is what an ended access token answers. So when the stream closes
// for good, this asks for a new session and opens it again, waiting longer after each failed try.
import { refreshOutcome, type RefreshOutcome } from './api-client';

type StreamSource = {
  readyState: number;
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  addEventListener(name: string, handler: () => void): void;
  close(): void;
};

export type StreamHooks = {
  /** The stream is open. `reconnected` is true after a loss, when events may have been missed. */
  onConnected?: (reconnected: boolean) => void;
  onDisconnected?: () => void;
};

export type StreamDeps = {
  create?: (url: string) => StreamSource;
  refresh?: () => Promise<RefreshOutcome>;
};

const CLOSED = 2;
const MAX_WAIT_MS = 30_000;

/** Opens the stream and calls a handler for each event it names. Returns a function that closes it for good. */
export function openEventStream(
  handlers: Record<string, () => void>,
  hooks: StreamHooks = {},
  {
    create = (url) => new EventSource(url, { withCredentials: true }) as unknown as StreamSource,
    refresh = refreshOutcome,
  }: StreamDeps = {},
): () => void {
  let source: StreamSource | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let opened = false;
  let failures = 0;

  // Asks for a new session, then opens the stream. The first try is at once, because an ended access token is the usual
  // reason; then 1 s, 2 s, 4 s, up to 30 s. Only a "sign in again" answer stops it: a failed network or an account
  // change in progress is tried again, and so is the stream when the phone comes back online.
  function retry() {
    clearTimeout(timer);
    const wait = failures === 0 ? 0 : Math.min(MAX_WAIT_MS, 1000 * 2 ** (failures - 1));
    failures += 1;
    timer = setTimeout(() => {
      void refresh().then((outcome) => {
        if (stopped) return;
        if (outcome === 'ok') connect();
        else if (outcome !== 'denied') retry();
      });
    }, wait);
  }
  const retryNow = () => {
    if (stopped || (source && source.readyState !== CLOSED)) return;
    failures = 0;
    retry();
  };

  function connect() {
    const next = create('/api/events');
    source = next;
    next.onopen = () => {
      failures = 0;
      hooks.onConnected?.(opened);
      opened = true;
    };
    next.onerror = () => {
      if (stopped) return;
      hooks.onDisconnected?.();
      if (next.readyState !== CLOSED) return; // the browser is already trying again
      retry();
    };
    Object.entries(handlers).forEach(([name, handler]) => next.addEventListener(name, handler));
  }

  connect();
  if (typeof window !== 'undefined') window.addEventListener('online', retryNow);
  return () => {
    stopped = true;
    if (typeof window !== 'undefined') window.removeEventListener('online', retryNow);
    clearTimeout(timer);
    source?.close();
  };
}
