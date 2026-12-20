// Proves sign-in behaves as the standards require: a good secret opens a session cookie, every wrong
// answer looks the same, inactive users are refused, repeated failures are limited, and logout clears the cookie.

import bcrypt from 'bcryptjs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { createRateLimiter } from '../../lib/rate-limit.ts';
import { createEventHub } from '../../lib/sse.ts';
import { AUTH_COOKIE } from '../../middleware/auth.ts';
import type { LoginUser } from './auth.queries.ts';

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

function build(maxFailures = 3, accountMax = 20, webOrigin?: string) {
  return createApp({
    secret,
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
