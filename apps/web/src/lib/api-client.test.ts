// Proves a request that meets an ended access token refreshes the session once and is sent again, and that a wrong
// sign-in or a failed refresh is shown to the caller as it is.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, beginAuthChange, endAuthChange, getJson, postJson, setAccountId } from './api-client';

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

afterEach(() => {
  vi.unstubAllGlobals();
  setAccountId(null);
});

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

  it('does not send a request again as another account after a sign-out and a sign-in', async () => {
    // Account A starts a POST. A signs out and B signs in. Only then does A's POST come back as a 401.
    let answerFirst!: (response: Response) => void;
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url === '/api/jobs') return new Promise<Response>((resolve) => (answerFirst = resolve));
        return reply(204);
      }),
    );
    const posted = postJson('/jobs', { note: 'from A' });
    await beginAuthChange(); // A signs out, B signs in
    answerFirst(reply(401, { error: 'Your session has expired' }));
    await expect(posted).rejects.toMatchObject({ status: 401 });
    expect(calls).toEqual(['/api/jobs']); // no refresh with B's cookies, and no second POST
    endAuthChange();
  });

  it('does not refresh or send again while a sign-in is still going on, even for a request that began during it', async () => {
    // The change has begun, B's sign-in is pending, and a background request of A's comes back 401.
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        return reply(401);
      }),
    );
    await beginAuthChange();
    await expect(postJson('/jobs', { note: 'from A' })).rejects.toMatchObject({ status: 401 });
    expect(calls).toEqual(['/api/jobs']);
    endAuthChange();
  });

  it('does not send a request again after a sign-in in another tab, told over the channel', async () => {
    let answerFirst!: (response: Response) => void;
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url === '/api/jobs') return new Promise<Response>((resolve) => (answerFirst = resolve));
        return reply(204);
      }),
    );
    const posted = postJson('/jobs', { note: 'from A' });
    const otherTab = new BroadcastChannel('dharti-auth');
    otherTab.postMessage('begin'); // B signs in from another tab, which shares the cookies
    await new Promise((resolve) => setTimeout(resolve, 20));
    answerFirst(reply(401));
    await expect(posted).rejects.toMatchObject({ status: 401 });
    expect(calls).toEqual(['/api/jobs']);
    otherTab.postMessage('end');
    await new Promise((resolve) => setTimeout(resolve, 20));
    otherTab.close();
  });

  it('names the account it believes it is using, and starts over when the server says another one signed in', async () => {
    const seen: (string | null)[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        seen.push(new Headers(init?.headers).get('X-Account-Id'));
        return reply(409, { error: 'Another account signed in', code: 'ACCOUNT_CHANGED' });
      }),
    );
    setAccountId(7);
    await expect(postJson('/jobs', {})).rejects.toMatchObject({ status: 409, code: 'ACCOUNT_CHANGED' });
    expect(seen).toEqual(['7']);
  });

  it('does not send a request again when the sign-in changed while the refresh was running', async () => {
    let answerRefresh!: (response: Response) => void;
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url === '/api/auth/refresh') return new Promise<Response>((resolve) => (answerRefresh = resolve));
        return reply(401);
      }),
    );
    const posted = postJson('/jobs', { note: 'from A' });
    await vi.waitFor(() => expect(calls).toContain('/api/auth/refresh'));
    const change = beginAuthChange(); // someone signs in while A's refresh is still out
    answerRefresh(reply(204));
    await change;
    endAuthChange();
    await expect(posted).rejects.toMatchObject({ status: 401 });
    expect(calls.filter((url) => url === '/api/jobs')).toHaveLength(1);
  });

  it('cancels a refresh that is still in flight, so its cookies cannot arrive after a sign-out', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url !== '/api/auth/refresh') return reply(401);
        signal = init?.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
        );
      }),
    );
    const read = getJson('/farmers');
    await vi.waitFor(() => expect(signal).toBeDefined());
    await beginAuthChange(); // waits for the cancelled refresh to settle
    expect(signal?.aborted).toBe(true);
    await expect(read).rejects.toMatchObject({ status: 401 });
    endAuthChange();
  });
});
