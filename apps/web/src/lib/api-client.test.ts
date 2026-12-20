// Proves a request that meets an ended access token refreshes the session once and is sent again, and that a wrong
// sign-in or a failed refresh is shown to the caller as it is.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, getJson, postJson } from './api-client';

const reply = (status: number, body: unknown = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

function stubFetch(answers: Record<string, Response[]>) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      calls.push(url);
      const next = answers[url]?.shift();
      if (!next) throw new Error(`unexpected ${url}`);
      return next;
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('refreshes once on a 401 and sends the request again', async () => {
    const calls = stubFetch({
      '/api/farmers': [reply(401, { error: 'Your session has expired' }), reply(200, { items: [] })],
      '/api/auth/refresh': [reply(204)],
    });
    await expect(getJson('/farmers')).resolves.toEqual({ items: [] });
    expect(calls).toEqual(['/api/farmers', '/api/auth/refresh', '/api/farmers']);
  });

  it('shares one refresh between requests that fail together', async () => {
    const calls = stubFetch({
      '/api/a': [reply(401), reply(200, { a: 1 })],
      '/api/b': [reply(401), reply(200, { b: 1 })],
      '/api/auth/refresh': [reply(204)],
    });
    await Promise.all([getJson('/a'), getJson('/b')]);
    expect(calls.filter((url) => url === '/api/auth/refresh')).toHaveLength(1);
  });

  it('gives the 401 to the caller when the refresh fails', async () => {
    stubFetch({
      '/api/farmers': [reply(401, { error: 'Please sign in' })],
      '/api/auth/refresh': [reply(401)],
    });
    await expect(getJson('/farmers')).rejects.toMatchObject({ status: 401, message: 'Please sign in' });
  });

  it('does not refresh for a wrong sign-in', async () => {
    const calls = stubFetch({ '/api/auth/login': [reply(401, { error: 'Wrong phone or secret' })] });
    await expect(postJson('/auth/login', { phone: '1' })).rejects.toBeInstanceOf(ApiError);
    expect(calls).toEqual(['/api/auth/login']);
  });

  it('does not refresh again when the retried request is refused', async () => {
    const calls = stubFetch({
      '/api/farmers': [reply(401), reply(401)],
      '/api/auth/refresh': [reply(204)],
    });
    await expect(getJson('/farmers')).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(3);
  });
});
