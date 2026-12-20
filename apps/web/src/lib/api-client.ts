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
const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout'];

// Counts sign-ins and sign-outs. A request remembers the count it started under, and is never sent again, nor given a
// refreshed session, after the count has moved: it belongs to whoever was signed in then, not to whoever is now.
let generation = 0;
let refreshing: { done: Promise<boolean>; cancel: () => void } | null = null;

/** Asks for a new access token. Calls made together share one request, and the answer says whether it worked. */
export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    const controller = new AbortController();
    const done = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      signal: controller.signal,
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
    refreshing = { done, cancel: () => controller.abort() };
  }
  return refreshing.done;
}

/**
 * Call before a sign-in, sign-up or sign-out. Requests already on their way will not be sent again as the next
 * account, and a refresh still in flight is cancelled and waited for, so its cookies cannot arrive after the change.
 */
export async function beginAuthChange(): Promise<void> {
  generation += 1;
  const pending = refreshing;
  pending?.cancel();
  await pending?.done;
}

/** fetch for the API: sends the cookies, and on a 401 refreshes the session and sends the same request again. */
async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const started = generation;
  const send = () => fetch(`/api${path}`, { ...init, credentials: 'include' });
  const response = await send();
  if (response.status !== 401 || NO_REFRESH.includes(path) || started !== generation) return response;
  const refreshed = await refreshSession();
  return refreshed && started === generation ? send() : response;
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
