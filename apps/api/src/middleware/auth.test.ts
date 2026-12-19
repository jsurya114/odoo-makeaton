// Proves the session cookie and role guard behave as the standards require.

import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AUTH_COOKIE, requireAuth, requireRole, signSession } from './auth.ts';
import { errorHandler } from './error-handler.ts';

const secret = 'test-secret-with-enough-length';

function app() {
  const a = express();
  a.use(cookieParser());
  a.get('/owner', requireAuth(secret), requireRole('owner'), (req, res) => res.json({ id: req.user?.id }));
  a.use(errorHandler);
  return a;
}

describe('auth', () => {
  it('refuses a request with no session', async () => {
    expect((await request(app()).get('/owner')).status).toBe(401);
  });

  it('refuses a role that is not allowed', async () => {
    const token = signSession({ id: 7, role: 'operator' }, secret);
    const res = await request(app()).get('/owner').set('Cookie', `${AUTH_COOKIE}=${token}`);
    expect(res.status).toBe(403);
  });

  it('lets the right role through', async () => {
    const token = signSession({ id: 7, role: 'owner' }, secret);
    const res = await request(app()).get('/owner').set('Cookie', `${AUTH_COOKIE}=${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 7 });
  });

  it('refuses a token signed with another secret', async () => {
    const token = signSession({ id: 7, role: 'owner' }, 'another-secret-with-enough-length');
    expect((await request(app()).get('/owner').set('Cookie', `${AUTH_COOKIE}=${token}`)).status).toBe(401);
  });
});
