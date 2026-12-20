// Centralizes same-origin API calls and the repository's error response shape. The access token lasts minutes, so a
// request that answers 401 asks /auth/refresh for a new one and is sent once more; only if that fails does the
// caller see the 401 and the app goes to the sign-in page.
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly fields: Record<string, string>;

  constructor(status: number, message: string, code?: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** Paths that must not trigger a refresh: a wrong sign-in is a real 401, and refresh itself cannot refresh. */
const AUTH_CHANGE_PATHS = ['/auth/login', '/auth/register', '/auth/logout'];
const NO_REFRESH = [...AUTH_CHANGE_PATHS, '/auth/refresh'];

// Counts sign-ins and sign-outs. A request remembers the count it started under, and is never sent again, nor given a
// refreshed session, after the count has moved: it belongs to whoever was signed in then, not to whoever is now.
// While an account change is going on (here, or in another tab, which says so over a BroadcastChannel) nothing is
// refreshed or sent again either. The server settles what the tabs cannot: every request says which account it
// believes it is, and the server refuses one that does not match the cookies.
let generation = 0;
let changing = 0;
let remoteChangeUntil = 0;
let accountId: number | null = null;
let refreshing: { done: Promise<RefreshOutcome>; cancel: () => void } | null = null;

/** ok: new cookies. denied: the server says sign in again. network: could not reach it. busy: an account change. */
export type RefreshOutcome = 'ok' | 'denied' | 'network' | 'busy';

const REMOTE_CHANGE_MS = 30_000;
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('dharti-auth');
if (channel) {
  channel.onmessage = (event: MessageEvent<unknown>) => {
    generation += 1;
    remoteChangeUntil = event.data === 'begin' ? Date.now() + REMOTE_CHANGE_MS : 0;
    if (event.data === 'begin' && !hasCookieLock()) refreshing?.cancel();
  };
}

const accountChanging = () => changing > 0 || Date.now() < remoteChangeUntil;

// Cookie-setting requests must finish in order even when different tabs use the same cookie jar.
// Web Locks provide this ordering in supported secure contexts; the channel/identity fence is the fallback.
const hasCookieLock = () =>
  typeof window !== 'undefined' && typeof navigator !== 'undefined' && !!navigator.locks;
function withCookieLock<T>(work: () => Promise<T>): Promise<T> {
  return hasCookieLock() ? navigator.locks.request('dharti-auth-cookies', work) : work();
}

export async function withAuthChange<T>(work: () => Promise<T>): Promise<T> {
  await beginAuthChange();
  try {
    return await withCookieLock(work);
  } finally {
    endAuthChange();
  }
}

/** Which account this tab is showing, sent with every request. Null when nobody is signed in. */
export function setAccountId(id: number | null): void {
  accountId = id;
}

/** Asks for a new access token. Calls made together share one request. */
export function refreshOutcome(): Promise<RefreshOutcome> {
  if (accountChanging()) return Promise.resolve('busy');
  if (!refreshing) {
    const controller = new AbortController();
    const started = generation;
    const expected = accountId;
    const done = withCookieLock(async (): Promise<RefreshOutcome> => {
      if (accountChanging() || started !== generation) return 'busy';
      const headers = new Headers();
      if (expected !== null) headers.set('X-Account-Id', String(expected));
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
        headers,
      });
      if (response.ok) return 'ok';
      return response.status === 401 || response.status === 409 ? 'denied' : 'network';
    })
      .catch((): RefreshOutcome => 'network')
      .finally(() => {
        refreshing = null;
      });
    refreshing = { done, cancel: () => controller.abort() };
  }
  return refreshing.done;
}

/** The same, as a yes or no. */
export async function refreshSession(): Promise<boolean> {
  return (await refreshOutcome()) === 'ok';
}

/**
 * Call before a sign-in, sign-up or sign-out, and `endAuthChange` after it (in a `finally`). Requests already on
 * their way will not be sent again as the next account, no refresh starts in between, and a refresh still in flight is
 * cancelled and waited for, so its cookies cannot arrive after the change. Other tabs are told.
 */
export async function beginAuthChange(): Promise<void> {
  changing += 1;
  generation += 1;
  channel?.postMessage('begin');
  const pending = refreshing;
  if (!hasCookieLock()) pending?.cancel();
  await pending?.done;
}

export function endAuthChange(): void {
  changing = Math.max(0, changing - 1);
  generation += 1; // what started during the change was started under the old or the changing account
  channel?.postMessage('end');
}

/** fetch for the API: sends the cookies, and on a 401 refreshes the session and sends the same request again. */
async function call(path: string, init: RequestInit = {}): Promise<Response> {
  // Do not even send a background write while a cookie-setting account transition is pending.
  if (accountChanging() && !(changing > 0 && AUTH_CHANGE_PATHS.includes(path)))
    return new Response(JSON.stringify({ error: 'Session changing', code: 'SESSION_CHANGING' }), {
      status: 409,
      headers: { 'Content-Type': 'application/json' },
    });
  const started = generation;
  const expected = accountId;
  const send = () => {
    const headers = new Headers(init.headers);
    if (expected !== null) headers.set('X-Account-Id', String(expected));
    return fetch(`/api${path}`, { ...init, headers, credentials: 'include' });
  };
  const response = await send();
  if (response.status === 409 && accountId !== null && (await isAccountChanged(response))) {
    // Another tab signed in as someone else: this tab is showing the wrong account. Start again from the server.
    if (typeof window !== 'undefined') window.location.reload();
    return response;
  }
  if (response.status !== 401 || NO_REFRESH.includes(path) || started !== generation || accountChanging())
    return response;
  const refreshed = await refreshSession();
  return refreshed && started === generation && expected === accountId && !accountChanging()
    ? send()
    : response;
}

async function isAccountChanged(response: Response): Promise<boolean> {
  try {
    const payload: unknown = await response.clone().json();
    return (
      typeof payload === 'object' &&
      payload !== null &&
      'code' in payload &&
      payload.code === 'ACCOUNT_CHANGED'
    );
  } catch {
    return false;
  }
}

export function postJson<TResponse>(path: string, body: unknown): Promise<TResponse> {
  return sendJson('POST', path, body);
}

/** Changes part of a record: only the fields in the body. */
export function patchJson<TResponse>(path: string, body: unknown): Promise<TResponse> {
  return sendJson('PATCH', path, body);
}

/** Deletes a record. The server answers 204 with nothing to read. */
export async function deleteRequest(path: string): Promise<void> {
  const response = await call(path, { method: 'DELETE' });
  if (!response.ok) throw await readApiError(response);
}

async function sendJson<TResponse>(
  method: 'POST' | 'PATCH',
  path: string,
  body: unknown,
): Promise<TResponse> {
  const response = await call(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) throw await readApiError(response);
  if (response.status === 204) return undefined as TResponse;

  return (await response.json()) as TResponse;
}

/** Sends a file as multipart form data. The browser sets the boundary, so no Content-Type header is given. */
export async function postForm<TResponse>(path: string, form: FormData): Promise<TResponse> {
  const response = await call(path, { method: 'POST', body: form });
  if (!response.ok) throw await readApiError(response);
  return (await response.json()) as TResponse;
}

export async function getJson<TResponse>(path: string, signal?: AbortSignal): Promise<TResponse> {
  const response = await call(path, signal ? { signal } : {});
  if (!response.ok) throw await readApiError(response);
  return (await response.json()) as TResponse;
}

async function readApiError(response: Response) {
  let message = response.statusText || 'Request failed';
  let code: string | undefined;
  let fields: Record<string, string> = {};
  try {
    const payload: unknown = await response.json();
    if (typeof payload === 'object' && payload !== null) {
      if ('error' in payload && typeof payload.error === 'string') message = payload.error;
      if ('code' in payload && typeof payload.code === 'string') code = payload.code;
      if ('fields' in payload && typeof payload.fields === 'object' && payload.fields !== null) {
        fields = Object.fromEntries(
          Object.entries(payload.fields).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string',
          ),
        );
      }
    }
  } catch {
    message = response.statusText || 'Request failed';
  }
  return new ApiError(response.status, message, code, fields);
}
