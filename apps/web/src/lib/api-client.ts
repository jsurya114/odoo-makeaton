// Centralizes same-origin API calls and the repository's error response shape.
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function postJson<TResponse>(path: string, body: unknown): Promise<TResponse> {
  const response = await fetch(`/api${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) throw await readApiError(response);

  return (await response.json()) as TResponse;
}

export async function getJson<TResponse>(path: string): Promise<TResponse> {
  const response = await fetch(`/api${path}`, { credentials: 'include' });
  if (!response.ok) throw await readApiError(response);
  return (await response.json()) as TResponse;
}

async function readApiError(response: Response) {
  if (!response.ok) {
    let message = response.statusText;
    try {
      const payload: unknown = await response.json();
      if (
        typeof payload === 'object' &&
        payload !== null &&
        'error' in payload &&
        typeof payload.error === 'string'
      ) {
        message = payload.error;
      }
    } catch {
      message = response.statusText || 'Request failed';
    }
    return new ApiError(response.status, message);
  }
  return new ApiError(response.status, response.statusText);
}
