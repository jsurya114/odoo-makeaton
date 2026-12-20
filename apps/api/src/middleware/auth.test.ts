// Proves the session cookie is checked against the database and the role guard behaves as the standards require.

import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AUTH_COOKIE, requireAuth, requireRole, signSession, type UserLoader } from './auth.ts';
import { errorHandler } from './error-handler.ts';

const secret = 'test-secret-with-enough-length-32chars';

type Row = { id: number; role: string; isActive: boolean; version?: number };
const users = new Map<number, Row>([
  [1, { id: 1, role: 'owner', isActive: true }],
  [2, { id: 2, role: 'operator', isActive: true }],
  [3, { id: 3, role: 'staff', isActive: false }],
  [4, { id: 4, role: 'mechanic', isActive: true }],
  [5, { id: 5, role: 'owner', isActive: true, version: 2 }],
]);
const loadUser: UserLoader = async (id, sessionVersion) => {
  const user = users.get(id);
  return user && (user.version ?? 1) === sessionVersion ? user : undefined;
};

function app() {
  const a = express();
  a.use(cookieParser());
  a.get('/owner', requireAuth(loadUser, secret), requireRole('owner'), (req, res) =>
    res.json({ id: req.user?.id, role: req.user?.role }),
  );
  a.use(errorHandler);
  return a;
}
const asUser = (id: number, key = secret) =>
  request(app())
    .get('/owner')
    .set('Cookie', `${AUTH_COOKIE}=${signSession(id, key)}`);

describe('auth', () => {
  it('refuses a request with no session', async () => {
    expect((await request(app()).get('/owner')).status).toBe(401);
  });

  it('lets the owner through, with the role taken from the database row', async () => {
    const res = await asUser(1);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 1, role: 'owner' });
  });

  it('refuses a user who does not exist', async () => {
    expect((await asUser(999)).status).toBe(401);
  });

  it('refuses a deactivated user', async () => {
    expect((await asUser(3)).status).toBe(401);
  });

  it('refuses a role that no longer exists', async () => {
    expect((await asUser(4)).status).toBe(401);
  });

  it('applies a role change at once, whatever the token says', async () => {
    const forged = jwt.sign({ role: 'owner', ver: 1, typ: 'access' }, secret, {
      subject: '2',
      algorithm: 'HS256',
    });
    const res = await request(app()).get('/owner').set('Cookie', `${AUTH_COOKIE}=${forged}`);
    expect(res.status).toBe(403); // user 2 is an operator in the database
  });

  it('refuses a session from before the secret was changed, and one with no version', async () => {
    const get = (token: string) => request(app()).get('/owner').set('Cookie', `${AUTH_COOKIE}=${token}`);
    expect((await get(signSession(5, secret, 2))).status).toBe(200);
    expect((await get(signSession(5, secret, 1))).status).toBe(401);
    const unversioned = jwt.sign({ typ: 'access' }, secret, { subject: '1', algorithm: 'HS256' });
    expect((await get(unversioned)).status).toBe(401);
    // A token with no kind, such as one signed before refresh tokens existed, is refused too.
    const untyped = jwt.sign({ ver: 1 }, secret, { subject: '1', algorithm: 'HS256' });
    expect((await get(untyped)).status).toBe(401);
  });

  it('refuses a token signed with another secret', async () => {
    expect((await asUser(1, 'another-secret-with-enough-length-32c')).status).toBe(401);
  });

  it('refuses an unsigned (alg=none) token', async () => {
    const none = jwt.sign({}, '', { subject: '1', algorithm: 'none' });
    expect((await request(app()).get('/owner').set('Cookie', `${AUTH_COOKIE}=${none}`)).status).toBe(401);
  });
});
