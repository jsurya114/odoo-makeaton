// Pictures and printable bills are opened by the browser itself, not by api-client, so they cannot refresh an ended
// access token by themselves. While the app is open this renews the session before the 15 minute access token ends,
// and again when a tab comes back to the front after a pause.
import { refreshSession } from './api-client';

export const KEEP_ALIVE_MS = 10 * 60 * 1000;

type PageLike = {
  visibilityState: string;
  addEventListener(name: 'visibilitychange', handler: () => void): void;
  removeEventListener(name: 'visibilitychange', handler: () => void): void;
};

/** Starts renewing the session. Returns a function that stops it. */
export function startSessionKeepAlive(refresh: () => Promise<boolean>, page: PageLike): () => void {
  let last = Date.now();
  const renew = () => {
    last = Date.now();
    void refresh();
  };
  const timer = setInterval(() => {
    if (page.visibilityState === 'visible') renew();
  }, KEEP_ALIVE_MS);
  const onVisible = () => {
    if (page.visibilityState === 'visible' && Date.now() - last >= KEEP_ALIVE_MS / 2) renew();
  };
  page.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(timer);
    page.removeEventListener('visibilitychange', onVisible);
  };
}

export const keepSessionAlive = () => startSessionKeepAlive(refreshSession, document);
