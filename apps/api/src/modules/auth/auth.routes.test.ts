// Proves sign-in behaves as the standards require: a good secret opens a session cookie, every wrong
// answer looks the same, inactive users are refused, repeated failures are limited, and logout clears the cookie.

import bcrypt from 'bcryptjs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import jwt from 'jsonwebtoken';
import { AUTH_COOKIE, REFRESH_COOKIE, signRefresh, signSession } from '../../middleware/auth.ts';
import type { LoginUser } from './auth.queries.ts';
import { createMemorySessionStore, type SessionStore } from './sessions.queries.ts';

const secret = 'test-secret-with-enough-length-32chars';
const hash = bcrypt.hashSync('correct-pin', 4);
const users = new Map<string, LoginUser>([
  [
    '9876543210',
    { id: 1, fullName: 'Owner', role: 'owner', isActive: true, passwordHash: hash, sessionVersion: 1 },
  ],
  [
    '9876543211',
    { id: 2, fullName: 'Gone', role: 'staff', isActive: false, passwordHash: hash, sessionVersion: 1 },
  ],
]);

function build(maxFailures = 3, accountMax = 20, webOrigin?: string, sessions?: SessionStore) {
  return createApp({
    secret,
    ...(sessions ? { sessions } : {}),
    ...(webOrigin ? { webOrigin } : {}),
    secureCookie: false,
    findUser: async (phone) => users.get(phone),
    loadUser: async (id) => {
      const u = [...users.values()].find((x) => x.id === id);
      return u && { id: u.id, role: u.role, isActive: u.isActive };
    },
    limiter: createRateLimiter(maxFailures, 60_000),
    accountLimiter: createRateLimiter(accountMax, 60_000),
    hub: createEventHub(),
  });
}
const login = (app: ReturnType<typeof build>, phone: string, pin: string) =>
  request(app).post('/api/auth/login').send({ phone, secret: pin });

describe('POST /api/auth/login', () => {
  it('opens an httpOnly session cookie for a correct secret, and /me then works', async () => {
    const app = build();
    const res = await login(app, '9876543210', 'correct-pin');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 1, fullName: 'Owner', role: 'owner' });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain(`${AUTH_COOKIE}=`);
    expect(cookie).toContain('HttpOnly');
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie.split(';')[0]!);
    expect(me.body).toEqual({ id: 1, role: 'owner' });
  });

  it('gives the same answer for a wrong secret, an unknown phone and an inactive user', async () => {
    const app = build(10);
    const answers = await Promise.all([
      login(app, '9876543210', 'wrong-pin'),
      login(app, '9000000000', 'correct-pin'),
      login(app, '9876543211', 'correct-pin'),
    ]);
    for (const r of answers) {
      expect(r.status).toBe(401);
      expect(r.body.code).toBe('BAD_LOGIN');
      expect(r.headers['set-cookie']).toBeUndefined();
    }
    expect(new Set(answers.map((r) => r.body.error)).size).toBe(1);
  });

  it('limits repeated failures, even for the correct secret afterwards', async () => {
    const app = build(3);
    for (let i = 0; i < 3; i++) await login(app, '9876543210', 'wrong-pin');
    const blocked = await login(app, '9876543210', 'correct-pin');
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('counts a burst of tries at once, so guesses sent together cannot all be tried', async () => {
    const app = build(5);
    const answers = await Promise.all(
      Array.from({ length: 20 }, () => login(app, '9876543210', 'wrong-pin')),
    );
    expect(answers.filter((r) => r.status === 401)).toHaveLength(5);
    expect(answers.filter((r) => r.status === 429)).toHaveLength(15);
  });

  it('limits one phone across many addresses with the account limit', async () => {
    const app = build(100, 4);
    const answers: number[] = [];
    for (let i = 0; i < 8; i++) {
      answers.push(
        (
          await request(app)
            .post('/api/auth/login')
            .set('X-Forwarded-For', `10.0.0.${i}`)
            .send({ phone: '9876543210', secret: 'wrong-pin' })
        ).status,
      );
    }
    expect(answers.filter((s) => s === 401)).toHaveLength(4);
    expect(answers.filter((s) => s === 429)).toHaveLength(4);
  });

  it("does not let one refused address use up the phone's tries", async () => {
    const app = build(3, 5);
    for (let i = 0; i < 10; i++) {
      await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', '10.0.0.1')
        .send({ phone: '9876543210', secret: 'wrong-pin' });
    }
    // 3 tries from the noisy address counted; the other 7 were refused before reaching the phone's count.
    const others: number[] = [];
    for (let i = 0; i < 4; i++) {
      others.push(
        (
          await request(app)
            .post('/api/auth/login')
            .set('X-Forwarded-For', '10.0.0.2')
            .send({ phone: '9876543210', secret: 'wrong-pin' })
        ).status,
      );
    }
    expect(others).toEqual([401, 401, 429, 429]); // 5 allowed for the phone, 3 already used by the noisy address
  });

  it('refuses a malformed phone with field messages', async () => {
    const res = await login(build(), '123', 'correct-pin');
    expect(res.status).toBe(400);
    expect(res.body.fields.phone).toBeDefined();
  });
});

/** The name=value part of each cookie a response sets. */
const cookiesOf = (res: request.Response) =>
  Object.fromEntries(
    ((res.headers['set-cookie'] ?? []) as unknown as string[]).map((line) => {
      const [pair = ''] = line.split(';');
      const at = pair.indexOf('=');
      return [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );

describe('access and refresh tokens', () => {
  let clock = Date.now();
  const sessions = () => createMemorySessionStore(() => clock);
  const appWithClock = () => build(3, 20, undefined, sessions());
  const refreshWith = (app: ReturnType<typeof build>, token: string | undefined) => {
    const req = request(app).post('/api/auth/refresh');
    return token === undefined ? req : req.set('Cookie', `${REFRESH_COOKIE}=${token}`);
  };
  const signIn = async (app: ReturnType<typeof build>) =>
    cookiesOf(await login(app, '9876543210', 'correct-pin'));

  it('sign-in sets a 15 minute access cookie and a 7 day refresh cookie kept to the auth routes', async () => {
    const res = await login(build(), '9876543210', 'correct-pin');
    const lines = res.headers['set-cookie'] as unknown as string[];
    const access = lines.find((line) => line.startsWith(`${AUTH_COOKIE}=`))!;
    const refresh = lines.find((line) => line.startsWith(`${REFRESH_COOKIE}=`))!;
    expect(access).toContain('Max-Age=900');
    expect(refresh).toContain('Path=/api/auth');
    expect(refresh).toContain('HttpOnly');
    const cookies = cookiesOf(res);
    const lifetime = (token: string) => {
      const { exp, iat } = jwt.decode(token) as { exp: number; iat: number };
      return exp - iat;
    };
    expect(lifetime(cookies[AUTH_COOKIE]!)).toBe(15 * 60);
    expect(lifetime(cookies[REFRESH_COOKIE]!)).toBe(7 * 24 * 60 * 60);
    expect(jwt.decode(cookies[REFRESH_COOKIE]!)).toMatchObject({
      sid: expect.any(String),
      jti: expect.any(String),
    });
  });

  it('refresh gives a new pair that works, without the access token, which has ended', async () => {
    const app = appWithClock();
    const first = await signIn(app);
    const res = await refreshWith(app, first[REFRESH_COOKIE]);
    expect(res.status).toBe(204);
    const next = cookiesOf(res);
    const me = await request(app).get('/api/auth/me').set('Cookie', `${AUTH_COOKIE}=${next[AUTH_COOKIE]}`);
    expect(me.body).toEqual({ id: 1, role: 'owner' });
    expect(next[REFRESH_COOKIE]).not.toBe(first[REFRESH_COOKIE]);
  });

  it('refuses a refresh token that was already swapped, and then ends the whole session', async () => {
    const app = appWithClock();
    const first = await signIn(app);
    const second = cookiesOf(await refreshWith(app, first[REFRESH_COOKIE]));
    clock += 180_000;
    // The copy of the first token comes back three minutes later, after the overlap: refused, and the session is over for everyone.
    expect((await refreshWith(app, first[REFRESH_COOKIE])).status).toBe(401);
    expect((await refreshWith(app, second[REFRESH_COOKIE])).status).toBe(401);
  });

  it('ends the session when a token from before the last one comes back, not only the one before it', async () => {
    const app = appWithClock();
    const first = await signIn(app);
    const second = cookiesOf(await refreshWith(app, first[REFRESH_COOKIE]));
    clock += 180_000;
    const third = cookiesOf(await refreshWith(app, second[REFRESH_COOKIE]));
    clock += 180_000;
    expect((await refreshWith(app, first[REFRESH_COOKIE])).status).toBe(401); // two swaps old
    expect((await refreshWith(app, third[REFRESH_COOKIE])).status).toBe(401); // the session is over
  });

  it('does not report a logout that did not happen when the session store fails', async () => {
    const store = createMemorySessionStore();
    const app = build(3, 20, undefined, {
      ...store,
      revoke: async () => Promise.reject(new Error('db down')),
    });
    const signed = await signIn(app);
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', `${REFRESH_COOKIE}=${signed[REFRESH_COOKIE]}`);
    expect(res.status).toBe(500);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('lets two tabs refresh at the same moment without ending the session', async () => {
    const app = appWithClock();
    const first = await signIn(app);
    const winner = cookiesOf(await refreshWith(app, first[REFRESH_COOKIE]));
    const repeat = await refreshWith(app, first[REFRESH_COOKIE]);
    expect(repeat.status).toBe(204);
    const latest = cookiesOf(repeat);
    expect(latest[REFRESH_COOKIE]).toBeDefined();
    // Whichever answer reaches the browser last, its cookie still works.
    expect((await refreshWith(app, winner[REFRESH_COOKIE])).status).toBe(204);
    expect((await refreshWith(app, latest[REFRESH_COOKIE])).status).toBe(204);
  });

  it('recovers when the answer to a refresh was lost: the old cookie works again for two minutes', async () => {
    const app = appWithClock();
    const first = await signIn(app);
    await refreshWith(app, first[REFRESH_COOKIE]); // the answer never reached the phone
    clock += 30_000;
    const retry = await refreshWith(app, first[REFRESH_COOKIE]);
    expect(retry.status).toBe(204);
    expect(cookiesOf(retry)[REFRESH_COOKIE]).toBeDefined();
    clock += 180_000; // too late now: the old cookie is a copy
    expect((await refreshWith(app, first[REFRESH_COOKIE])).status).toBe(401);
  });

  it('refuses a request that says it is another account than the cookies belong to', async () => {
    const app = appWithClock();
    const signed = await signIn(app);
    const cookie = `${AUTH_COOKIE}=${signed[AUTH_COOKIE]}`;
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', cookie).set('X-Account-Id', '1')).status,
    ).toBe(200);
    const other = await request(app).get('/api/auth/me').set('Cookie', cookie).set('X-Account-Id', '2');
    expect([other.status, other.body.code]).toEqual([409, 'ACCOUNT_CHANGED']);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(200);
  });

  it('does not refresh or revoke a different account from a stale tab', async () => {
    const app = appWithClock();
    const signed = await signIn(app);
    const cookie = `${REFRESH_COOKIE}=${signed[REFRESH_COOKIE]}`;
    for (const path of ['/api/auth/refresh', '/api/auth/logout']) {
      const response = await request(app).post(path).set('Cookie', cookie).set('X-Account-Id', '2');
      expect([response.status, response.body.code]).toEqual([409, 'ACCOUNT_CHANGED']);
      expect(response.headers['set-cookie']).toBeUndefined();
    }
    expect((await refreshWith(app, signed[REFRESH_COOKIE])).status).toBe(204);
  });

  it('logout ends the session on the server, so a copied refresh token stops working', async () => {
    const app = appWithClock();
    const signed = await signIn(app);
    const out = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', `${REFRESH_COOKIE}=${signed[REFRESH_COOKIE]}`);
    expect(out.status).toBe(204);
    expect(String(out.headers['set-cookie'])).toContain(`${REFRESH_COOKIE}=;`);
    expect(String(out.headers['set-cookie'])).toContain(`${AUTH_COOKIE}=;`);
    expect((await refreshWith(app, signed[REFRESH_COOKIE])).status).toBe(401);
  });

  it('ends a session 30 days after sign-in, however often it was refreshed', async () => {
    const app = appWithClock();
    let cookies = await signIn(app);
    for (const week of [1, 2, 3, 4]) {
      clock += 7 * 24 * 60 * 60 * 1000;
      const res = await refreshWith(app, cookies[REFRESH_COOKIE]);
      expect(res.status, `week ${week}`).toBe(204);
      cookies = cookiesOf(res);
    }
    clock += 3 * 24 * 60 * 60 * 1000;
    expect((await refreshWith(app, cookies[REFRESH_COOKIE])).status).toBe(401);
  });

  it('refuses refresh with no cookie, junk, an expired, forged or wrong-kind token, or a deactivated user', async () => {
    const app = appWithClock();
    const signed = await signIn(app);
    const claims = jwt.decode(signed[REFRESH_COOKIE]!) as { sid: string; jti: string };
    const expired = jwt.sign({ ver: 1, typ: 'refresh', sid: claims.sid }, secret, {
      subject: '1',
      jwtid: claims.jti,
      expiresIn: -10,
    });
    const forged = signRefresh(1, 'another-secret-with-enough-length-32c', 1, claims.sid, claims.jti);
    const gone = signRefresh(2, secret, 1, claims.sid, claims.jti);
    for (const token of [undefined, 'junk', expired, forged, gone, signSession(1, secret)]) {
      const res = await refreshWith(app, token);
      expect(res.status).toBe(401);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('keeps the two kinds apart: a refresh token cannot open the API', async () => {
    const app = appWithClock();
    const signed = await signIn(app);
    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE}=${signed[REFRESH_COOKIE]}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/logout and GET /api/events', () => {
  it('clears the cookie on logout', async () => {
    const res = await request(build()).post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect(String(res.headers['set-cookie'])).toContain(`${AUTH_COOKIE}=;`);
  });

  it('refuses the live stream without a session', async () => {
    expect((await request(build()).get('/api/events')).status).toBe(401);
  });

  it('refuses /me without a session', async () => {
    expect((await request(build()).get('/api/auth/me')).status).toBe(401);
  });
});

describe('CORS on the full app', () => {
  const webOrigin = 'http://localhost:5173';

  it('lets the web origin sign in and read the answer, cookie included', async () => {
    const app = build(3, 20, webOrigin);
    const preflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', webOrigin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type');
    expect(preflight.status).toBe(204);

    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', webOrigin)
      .send({ phone: '9876543210', secret: 'correct-pin' });
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(webOrigin);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(String(res.headers['set-cookie'])).toContain(`${AUTH_COOKIE}=`);
  });

  it('gives another origin no CORS headers, even on errors', async () => {
    const app = build(3, 20, webOrigin);
    const res = await request(app).get('/api/auth/me').set('Origin', 'https://evil.example');
    expect(res.status).toBe(401);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
