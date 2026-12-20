// Centralizes same-origin API calls and the repository's error response shape.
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

export function postJson<TResponse>(path: string, body: unknown): Promise<TResponse> {
  return sendJson('POST', path, body);
}

/** Changes part of a record: only the fields in the body. */
export function patchJson<TResponse>(path: string, body: unknown): Promise<TResponse> {
  return sendJson('PATCH', path, body);
}

/** Deletes a record. The server answers 204 with nothing to read. */
export async function deleteRequest(path: string): Promise<void> {
  const response = await fetch(`/api${path}`, { method: 'DELETE', credentials: 'include' });
  if (!response.ok) throw await readApiError(response);
}

async function sendJson<TResponse>(
  method: 'POST' | 'PATCH',
  path: string,
  body: unknown,
): Promise<TResponse> {
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) throw await readApiError(response);
  if (response.status === 204) return undefined as TResponse;

  return (await response.json()) as TResponse;
}

/** Sends a file as multipart form data. The browser sets the boundary, so no Content-Type header is given. */
export async function postForm<TResponse>(path: string, form: FormData): Promise<TResponse> {
  const response = await fetch(`/api${path}`, { method: 'POST', credentials: 'include', body: form });
  if (!response.ok) throw await readApiError(response);
  return (await response.json()) as TResponse;
}

export async function getJson<TResponse>(path: string, signal?: AbortSignal): Promise<TResponse> {
  const response = await fetch(`/api${path}`, { credentials: 'include', ...(signal ? { signal } : {}) });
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
