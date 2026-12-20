// POST /api/auth/login, POST /api/auth/refresh, POST /api/auth/logout, GET /api/auth/me. HTTP only: the rules live in auth.service.ts.

import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { loginSchema, type LoginInput } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { RateLimiter } from '../../lib/rate-limit.ts';
import {
  ACCESS_MINUTES,
  ACCOUNT_HEADER,
  AUTH_COOKIE,
  REFRESH_COOKIE,
  REFRESH_DAYS,
  readToken,
  requireAuth,
  signRefresh,
  signSession,
  type UserLoader,
} from '../../middleware/auth.ts';
import { validate } from '../../middleware/validate.ts';
import type { UserFinder } from './auth.queries.ts';
import { authenticate } from './auth.service.ts';
import type { SessionStore } from './sessions.queries.ts';

export interface AuthRouterOptions {
  findUser: UserFinder;
  loadUser: UserLoader;
  secret: string;
  /** Limits tries per phone and address: stops one person guessing a PIN. */
  limiter: RateLimiter;
  /** Limits tries per phone from any address, with a higher cap: stops guessing spread over many addresses. */
  accountLimiter: RateLimiter;
  secureCookie: boolean;
  /** The sign-in sessions behind refresh tokens. */
  sessions: SessionStore;
}

const ACCESS_MAX_AGE_MS = ACCESS_MINUTES * 60 * 1000;
const REFRESH_MAX_AGE_MS = REFRESH_DAYS * 24 * 60 * 60 * 1000;
/** The refresh cookie travels only to the auth routes, so ordinary requests never carry it. */
const REFRESH_PATH = '/api/auth';

export interface SessionContext {
  sessions: SessionStore;
  secret: string;
  secureCookie: boolean;
}

/** Sets a new access token and refresh token on this browser. */
function setSessionCookies(
  res: Response,
  { secret, secureCookie }: SessionContext,
  userId: number,
  sessionVersion: number | undefined,
  sessionId: string,
  tokenId: string,
): void {
  const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookie } as const;
  res.cookie(AUTH_COOKIE, signSession(userId, secret, sessionVersion), {
    ...cookie,
    maxAge: ACCESS_MAX_AGE_MS,
  });
  res.cookie(REFRESH_COOKIE, signRefresh(userId, secret, sessionVersion ?? 1, sessionId, tokenId), {
    ...cookie,
    path: REFRESH_PATH,
    maxAge: REFRESH_MAX_AGE_MS,
  });
}

/** Signs the user in on this browser as a new session. Used by sign-in and by a partner's sign-up. */
export async function startSession(
  res: Response,
  context: SessionContext,
  userId: number,
  sessionVersion?: number,
): Promise<void> {
  const tokenId = randomUUID();
  const sessionId = await context.sessions.open(userId, tokenId);
  setSessionCookies(res, context, userId, sessionVersion, sessionId, tokenId);
}

export function tooManyTries(res: Response, wait: number): never {
  res.setHeader('Retry-After', String(wait));
  throw new HttpError(
    429,
    `Too many wrong tries. Try again in ${Math.ceil(wait / 60)} minute(s)`,
    undefined,
    'TOO_MANY_TRIES',
  );
}

export function authRouter(options: AuthRouterOptions): Router {
  const { findUser, loadUser, secret, limiter, accountLimiter, secureCookie, sessions } = options;
  const context: SessionContext = { sessions, secret, secureCookie };
  const router = Router();

  router.post('/auth/login', validate(loginSchema), async (req, res) => {
    const input = req.validated?.body as LoginInput;
    const addressKey = `${input.phone}|${req.ip ?? ''}`;
    const accountKey = input.phone;
    // Count the tries now, before any slow work, so a burst of requests cannot all pass the check.
    // An address that is already refused never touches the phone's count, so one noisy address
    // cannot use up the tries that belong to the real user on another address.
    const addressWait = limiter.attempt(addressKey);
    if (addressWait > 0) tooManyTries(res, addressWait);
    const accountWait = accountLimiter.attempt(accountKey);
    if (accountWait > 0) {
      limiter.release(addressKey);
      tooManyTries(res, accountWait);
    }
    const user = await authenticate(findUser, input);
    // A correct sign-in clears this address's tries and gives back the account's try.
    limiter.reset(addressKey);
    accountLimiter.release(accountKey);
    await startSession(res, context, user.id, user.sessionVersion);
    res.json({ id: user.id, fullName: user.fullName, role: user.role });
  });

  // The browser calls this when the access token has ended. Each refresh swaps the refresh token for a new one, so a
  // copied token works once at most, and an old one coming back ends the session. A session cannot be refreshed
  // 30 days after its sign-in. The user is read from the database, so a deactivated user or one whose session version
  // was raised is refused here.
  router.post('/auth/refresh', async (req, res) => {
    let token: ReturnType<typeof readToken> = null;
    try {
      token = readToken(req, secret, 'refresh');
    } catch {
      // An expired or altered token is the same as none.
    }
    const user = token ? await loadUser(token.id, token.sessionVersion) : undefined;
    if (!token?.sessionId || !token.tokenId || !user || !user.isActive)
      throw new HttpError(401, 'Please sign in again');
    const claimed = req.header(ACCOUNT_HEADER);
    if (claimed !== undefined && claimed !== String(user.id))
      throw new HttpError(
        409,
        'Another account signed in on this device. Reloading',
        undefined,
        'ACCOUNT_CHANGED',
      );
    const nextId = randomUUID();
    const outcome = await sessions.rotate(token.sessionId, user.id, token.tokenId, nextId);
    if (outcome === 'refused') throw new HttpError(401, 'Please sign in again');
    setSessionCookies(res, context, user.id, token.sessionVersion, token.sessionId, nextId);
    res.status(204).end();
  });

  // Logging out ends the session on the server too, so a copy of its refresh token stops working at once.
  router.post('/auth/logout', async (req, res) => {
    let token: ReturnType<typeof readToken> = null;
    try {
      token = readToken(req, secret, 'refresh');
    } catch {
      // A token that is expired or altered has nothing to end.
    }
    const claimed = req.header(ACCOUNT_HEADER);
    if (token && claimed !== undefined && claimed !== String(token.id))
      throw new HttpError(
        409,
        'Another account signed in on this device. Reloading',
        undefined,
        'ACCOUNT_CHANGED',
      );
    // Outside the try: if the store fails, say so and keep the cookies, so the person can try again.
    if (token?.sessionId) await sessions.revoke(token.sessionId);
    const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookie } as const;
    res.clearCookie(AUTH_COOKIE, cookie);
    res.clearCookie(REFRESH_COOKIE, { ...cookie, path: REFRESH_PATH });
    res.status(204).end();
  });

  router.get('/auth/me', requireAuth(loadUser, secret), (req, res) => {
    res.json({ id: req.user!.id, role: req.user!.role });
  });

  return router;
}
